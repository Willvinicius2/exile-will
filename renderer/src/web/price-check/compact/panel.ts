import { AppConfig } from "@/web/Config";
import { rectOfPlace, type Place, type Size } from "@/web/overlay/placement";

/** Distance between the mouse and whatever is shown next to it. */
export const MOUSE_GAP = 22;
export const EDGE_GAP = 8;

const PANEL_WIDTH_REM = 56;
const PANEL_MIN_WIDTH_REM = 43;
const PANEL_HEIGHT_REM = 46;
/** Bigger screens get a bigger panel, so it is as easy to read as on this. */
const BASE_SCREEN_HEIGHT = 1080;

interface Point {
  x: number;
  y: number;
}

/**
 * Next to the mouse, but never outside the window.
 * @param mouse position inside of the window, in CSS pixels
 */
export function placeNextToMouse(mouse: Point, size: Size, bounds: Size) {
  const { width, height } = size;
  let x = mouse.x + MOUSE_GAP;
  if (x + width > bounds.width - EDGE_GAP) {
    x = mouse.x - MOUSE_GAP - width;
  }
  const y = Math.min(
    Math.max(EDGE_GAP, mouse.y - height / 2),
    bounds.height - height - EDGE_GAP,
  );
  return { x: Math.max(EDGE_GAP, x), y: Math.max(EDGE_GAP, y) };
}

/**
 * The size is fixed, because the main process has to know where the panel is
 * before the listings are loaded.
 * @param position of the mouse on the screen, in CSS pixels. Without a mouse
 *   the panel is in the center.
 * @param config what the player chose for the list
 */
export function panelRect(
  position: Point | null,
  config: { listPlace: Place | null; listSize: number },
) {
  const bounds = { width: window.innerWidth, height: window.innerHeight };
  const scale =
    Math.max(1, bounds.height / BASE_SCREEN_HEIGHT) * (config.listSize / 100);
  const rem = AppConfig().fontSize * scale;
  const fixed = config.listPlace;
  const mouse = !fixed &&
    position && {
      x: position.x - window.screenX,
      y: position.y - window.screenY,
    };
  const besideMouse = mouse
    ? Math.max(mouse.x, bounds.width - mouse.x) - MOUSE_GAP - EDGE_GAP
    : bounds.width;
  const size = {
    width: Math.min(
      PANEL_WIDTH_REM * rem,
      Math.max(PANEL_MIN_WIDTH_REM * rem, besideMouse),
      bounds.width - EDGE_GAP * 2,
    ),
    height: Math.min(PANEL_HEIGHT_REM * rem, bounds.height - EDGE_GAP * 2),
  };
  const place = mouse
    ? placeNextToMouse(mouse, size, bounds)
    : rectOfPlace(fixed ?? { x: 0.5, y: 0.5 }, size, bounds, EDGE_GAP);
  return { ...place, ...size, scale };
}
