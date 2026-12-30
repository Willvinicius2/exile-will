import type { Logger } from "../RemoteLogger";

/** `XINPUT_GAMEPAD`, one controller as Windows reports it. */
export interface GamepadState {
  buttons: number;
  leftTrigger: number;
  rightTrigger: number;
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
}

type ReadState = (slot: number) => GamepadState | null;

const MAX_SLOTS = 4;
/** Asking for a controller that isn't there is slow, so it's done rarely. */
const RESCAN_MS = 2000;

/**
 * Reads Xbox controllers. It only looks: the game receives the same input,
 * and nothing is ever sent to it.
 */
export class XInput {
  private slot: number | null = null;
  private nextScan = 0;

  private constructor(private readState: ReadState) {}

  static create(logger: Logger): XInput | null {
    if (process.platform !== "win32") return null;
    try {
      return new XInput(loadXInput());
    } catch (e) {
      logger.write(
        `error [Gamepad] Controllers are not available: ${(e as Error).message}`,
      );
      return null;
    }
  }

  read(): GamepadState | null {
    if (this.slot !== null) {
      const state = this.readState(this.slot);
      if (state) return state;
      this.slot = null;
    }
    const now = Date.now();
    if (now < this.nextScan) return null;
    this.nextScan = now + RESCAN_MS;
    for (let slot = 0; slot < MAX_SLOTS; slot += 1) {
      const state = this.readState(slot);
      if (state) {
        this.slot = slot;
        return state;
      }
    }
    return null;
  }
}

function loadXInput(): ReadState {
  // loaded here, so a missing library can't stop the app from starting
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const koffi = require("koffi") as typeof import("koffi");
  const getState = koffi
    .load("xinput1_4.dll")
    .func("__stdcall", "XInputGetState", "uint32", ["uint32", "void *"]);

  // XINPUT_STATE { DWORD packet; XINPUT_GAMEPAD pad }
  const buffer = Buffer.alloc(16);
  return (slot) => {
    if (getState(slot, buffer) !== 0) return null;
    return {
      buttons: buffer.readUInt16LE(4),
      leftTrigger: buffer.readUInt8(6),
      rightTrigger: buffer.readUInt8(7),
      leftX: buffer.readInt16LE(8),
      leftY: buffer.readInt16LE(10),
      rightX: buffer.readInt16LE(12),
      rightY: buffer.readInt16LE(14),
    };
  };
}
