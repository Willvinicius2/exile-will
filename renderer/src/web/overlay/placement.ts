import type { Anchor } from "./widgets";

export interface Size {
  width: number;
  height: number;
}
export interface Rect extends Size {
  x: number;
  y: number;
}
/** 0 to 1 of the room that is left on the screen, so it survives another resolution */
export interface Place {
  x: number;
  y: number;
}

const clamp = (value: number, max: number) =>
  Math.min(Math.max(value, 0), Math.max(0, max));

function along(place: number, size: number, bounds: number, gap: number) {
  const room = bounds - size - gap * 2;
  return room > 0 ? gap + place * room : (bounds - size) / 2;
}
function placeAlong(pos: number, size: number, bounds: number, gap: number) {
  const room = bounds - size - gap * 2;
  return room > 0 ? clamp((pos - gap) / room, 1) : 0.5;
}

export function rectOfPlace(
  place: Place,
  size: Size,
  bounds: Size,
  gap: number,
): Rect {
  return {
    ...size,
    x: along(place.x, size.width, bounds.width, gap),
    y: along(place.y, size.height, bounds.height, gap),
  };
}

export function placeOfRect(rect: Rect, bounds: Size, gap: number): Place {
  return {
    x: placeAlong(rect.x, rect.width, bounds.width, gap),
    y: placeAlong(rect.y, rect.height, bounds.height, gap),
  };
}

/** How much of the size is before the anchor, in each direction. */
const BEFORE: Record<string, number> = {
  t: 0,
  l: 0,
  c: 0.5,
  b: 1,
  r: 1,
};

export function rectOfAnchor(anchor: Anchor, size: Size, bounds: Size): Rect {
  const [vertical, horizontal] = anchor.pos;
  const x = (anchor.x / 100) * bounds.width - BEFORE[horizontal] * size.width;
  const y = (anchor.y / 100) * bounds.height - BEFORE[vertical] * size.height;
  return {
    ...size,
    x: clamp(x, bounds.width - size.width),
    y: clamp(y, bounds.height - size.height),
  };
}

/** Held by the closest corner, so it grows to the inside of the screen. */
export function anchorOfRect(rect: Rect, bounds: Size): Anchor {
  const isLeft = rect.x + rect.width / 2 <= bounds.width / 2;
  const isTop = rect.y + rect.height / 2 <= bounds.height / 2;
  const x = clamp(rect.x, bounds.width - rect.width);
  const y = clamp(rect.y, bounds.height - rect.height);
  return {
    pos: (isTop ? "t" : "b") + (isLeft ? "l" : "r"),
    x: ((isLeft ? x : x + rect.width) / bounds.width) * 100,
    y: ((isTop ? y : y + rect.height) / bounds.height) * 100,
  };
}
