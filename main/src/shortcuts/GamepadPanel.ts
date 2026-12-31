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
  ItemClick,
  PressDetector,
  pressedButtons,
} from "./GamepadInput";
import { GamepadState, XInput } from "./XInput";

const POLL_MS = 16;
/** A second click this soon after a failed one is the player trying again. */
const RETRY_MS = 8000;

export interface ItemSource {
  /**
   * Asks the game for the item under the controller.
   * @param throughChat see `Shortcuts.copyItemFromGamepad`
   * @returns null when the game didn't give any
   */
  copy: (throughChat: boolean) => Promise<string | null>;
  show: (action: GamepadAction, text: string) => void;
  /** Tells the player that the click was seen, but there was no item. */
  showProblem: () => void;
  /** The player turned it on in the settings. */
  canUseChat: () => boolean;
}

/**
 * Click L3 over an item to open the market list, or L3 with R3 for the bench.
 * B closes them. R3 shows only the price, until the controller is used again.
 *
 * While one of them is open the overlay has the focus, so the same buttons
 * shouldn't reach the game.
 */
export class GamepadPanel {
  private click = new ItemClick();
  private state: GamepadState | null = null;
  private panel: "list" | "craft" = "list";
  private presses = new PressDetector();
  private isOpen = false;
  private isClosing = false;
  /** `released` once the buttons that asked for the price are up */
  private price: "hidden" | "shown" | "released" = "hidden";
  /** the item of the click that is going on, null when the game gave none */
  private copying: Promise<string | null> | null = null;
  private usedChat = false;
  private failedAt = -Infinity;
  private log = createLog();

  constructor(
    logger: Logger,
    private server: ServerEvents,
    private overlay: OverlayWindow,
    private poeWindow: GameWindow,
    private items: ItemSource,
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
      this.forgetClick();
    }

    if (!this.isOpen) {
      if (!this.poeWindow.isActive) return;
      this.hidePriceWhenUsed(state);
      const event = this.click.update(state, Date.now());
      if (event === "start") {
        this.startCopy();
      } else if (event === "cancel") {
        this.copying = null;
      } else if (event) {
        this.finish(event);
      }
      return;
    }

    if (this.isClosing) {
      // the game gets the focus back only after B is up, otherwise the same
      // press would also close the inventory
      if (pressedButtons(state).size) return;
      this.isOpen = false;
      this.isClosing = false;
      this.forgetClick();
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

  private forgetClick() {
    this.click.reset();
    this.copying = null;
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
   * The game takes the keys for the item of the controller only while the
   * controller is being used, so it can't wait until the click is over.
   */
  private startCopy() {
    const isRetry = Date.now() - this.failedAt < RETRY_MS;
    this.usedChat = isRetry && this.items.canUseChat();
    this.copying = this.items.copy(this.usedChat).catch(() => null);
  }

  private async finish(action: GamepadAction) {
    const { copying, usedChat } = this;
    this.copying = null;
    const how = usedChat ? " through the chat" : "";
    const text = await copying;
    if (this.isOpen) return;
    if (!text) {
      // a hold or another button in between is not the player trying again
      this.failedAt = Date.now();
      this.log(`${action} clicked${how}, no item`);
      this.price = "shown";
      this.items.showProblem();
      return;
    }
    this.log(`${action} clicked${how}, item copied`);
    // while the chat keeps working, the shop or the stash is still open
    this.failedAt = usedChat ? Date.now() : -Infinity;
    this.items.show(action, text);
    if (action === "price") {
      this.price = "shown";
      return;
    }
    this.price = "hidden";
    this.panel = action;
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
