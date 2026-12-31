import { app } from "electron";
import fs from "node:fs";
import path from "node:path";
import type { Logger } from "../RemoteLogger";
import type { ServerEvents } from "../server";
import type { GameWindow } from "../windowing/GameWindow";
import type { OverlayWindow } from "../windowing/OverlayWindow";
import {
  GamepadAction,
  isIdle,
  PressDetector,
  pressedButtons,
  ItemHold,
} from "./GamepadInput";
import { GamepadState, XInput } from "./XInput";

const POLL_MS = 16;
/** How long the buttons can stay down before the second try is given up. */
const RELEASE_MS = 1500;

/**
 * Hold L3 over an item to open the market list, or L3 with R3 for the bench.
 * B closes them. R3 shows only the price, until the controller is used again.
 *
 * While one of them is open the overlay has the focus, so the same buttons
 * shouldn't reach the game.
 */
export class GamepadPanel {
  private hold = new ItemHold();
  private state: GamepadState | null = null;
  private panel: "list" | "craft" = "list";
  private presses = new PressDetector();
  private isOpen = false;
  private isClosing = false;
  /** `released` once the buttons that asked for the price are up */
  private price: "hidden" | "shown" | "released" = "hidden";
  private isCopying = false;
  /** called once nothing on the controller is touched */
  private onIdle: (() => void) | null = null;
  private log = createLog();

  constructor(
    logger: Logger,
    private server: ServerEvents,
    private overlay: OverlayWindow,
    private poeWindow: GameWindow,
    /** @returns false when there was no item to copy */
    private checkItem: (action: GamepadAction) => Promise<boolean>,
  ) {
    const gamepad = XInput.create(logger);
    this.log(gamepad ? "started" : "no controller support");
    if (!gamepad) return;

    setInterval(() => {
      if (!this.poeWindow.isActive && !this.isOpen) return;
      const state = gamepad.read();
      if (state) {
        this.state = state;
        this.update(state);
      }
    }, POLL_MS);
  }

  private update(state: GamepadState) {
    if (this.isOpen && !this.overlay.isInteractable) {
      // closed with the mouse or the keyboard
      this.isOpen = false;
      this.isClosing = false;
      this.hold.reset();
    }

    if (!this.isOpen) {
      if (!this.poeWindow.isActive) return;
      this.hidePriceWhenUsed(state);
      if (isIdle(state)) this.onIdle?.();
      const action = this.hold.update(state, Date.now());
      if (!action || this.isCopying) return;
      if (action === "price") this.showPrice();
      else this.open(action);
      return;
    }

    if (this.isClosing) {
      // the game gets the focus back only after B is up, otherwise the same
      // press would also close the inventory
      if (pressedButtons(state).size) return;
      this.isOpen = false;
      this.isClosing = false;
      this.hold.reset();
      this.overlay.assertGameActive();
      return;
    }

    for (const button of this.presses.update(state, Date.now())) {
      if (button === "B") {
        this.isClosing = true;
        return;
      }
      this.server.sendEventTo("broadcast", {
        name: "MAIN->OVERLAY::gamepad",
        payload: { button, panel: this.panel },
      });
    }
  }

  /** There is no mouse to move away from the item. */
  private hidePriceWhenUsed(state: GamepadState) {
    if (this.price === "shown" && isIdle(state)) {
      this.price = "released";
    } else if (this.price === "released" && !isIdle(state)) {
      this.price = "hidden";
      this.server.sendEventTo("broadcast", {
        name: "MAIN->OVERLAY::hide-exclusive-widget",
        payload: undefined,
      });
    }
  }

  /**
   * The game doesn't always answer while a button is down, so without an item
   * it's asked again after the release.
   */
  private async copy(action: GamepadAction) {
    this.isCopying = true;
    try {
      if (await this.checkItem(action)) {
        this.log(`${action} held, item copied`);
        return true;
      }
      const isReleased = await this.release();
      const isCopied = isReleased && (await this.checkItem(action));
      this.log(
        `${action} held, no item, ` +
          (isReleased ? `copied after release: ${isCopied}` : "still held"),
      );
      return isCopied;
    } finally {
      this.isCopying = false;
    }
  }

  private async release() {
    return await new Promise<boolean>((resolve) => {
      const finish = (isReleased: boolean) => {
        clearTimeout(timeout);
        this.onIdle = null;
        resolve(isReleased);
      };
      const timeout = setTimeout(() => finish(false), RELEASE_MS);
      this.onIdle = () => finish(true);
    });
  }

  private async showPrice() {
    if (await this.copy("price")) this.price = "shown";
  }

  private async open(panel: "list" | "craft") {
    if (!(await this.copy(panel))) return;
    this.price = "hidden";
    this.panel = panel;
    if (this.state) this.presses.reset(this.state);
    this.overlay.assertOverlayActive();
    this.isOpen = true;
  }
}

/** Kept in a file, since nobody has the settings open while playing. */
function createLog() {
  const file = path.join(app.getPath("userData"), "apt-data", "gamepad.log");
  // the folder is not there until the settings are saved once
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let flags = "w";
  return (message: string) => {
    const line = `${new Date().toISOString()} ${message}\n`;
    fs.writeFile(file, line, { flag: flags }, () => {});
    flags = "a";
  };
}
