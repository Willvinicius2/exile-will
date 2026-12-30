import type { StatFilterRoll } from "../filters/interfaces";

/** What the controller is on: the right column has all but the listings. */
export interface PickedLine {
  kind: "mod" | "needed" | "search" | "row";
  idx: number;
}

export interface PanelLayout {
  mods: number;
  hasNeeded: boolean;
  rows: number;
}

/** @param direction null only makes sure that the picked line still exists */
export function movePick(
  pick: PickedLine,
  direction: "up" | "down" | "left" | "right" | null,
  { mods, hasNeeded, rows }: PanelLayout,
): PickedLine {
  const listings = lines("row", rows);
  const options = mods
    ? [
        ...lines("mod", mods),
        ...lines("needed", hasNeeded ? 1 : 0),
        ...lines("search", 1),
      ]
    : [];

  let isLeft = pick.kind === "row";
  if (direction === "left") isLeft = true;
  if (direction === "right") isLeft = false;
  if (isLeft && !listings.length) isLeft = false;
  if (!isLeft && !options.length) isLeft = true;

  const column = isLeft ? listings : options;
  if (!column.length) return pick;
  const at = column.findIndex(
    (p) => p.kind === pick.kind && p.idx === pick.idx,
  );
  if (at === -1) {
    // the line is in the other column, or there are fewer lines now
    const isSameColumn = isLeft === (pick.kind === "row");
    return isSameColumn ? column[column.length - 1] : column[0];
  }
  const step = { up: -1, down: 1, left: 0, right: 0 }[direction ?? "left"];
  return column[Math.max(0, Math.min(at + step, column.length - 1))];
}

function lines(kind: PickedLine["kind"], count: number): PickedLine[] {
  return Array.from({ length: count }, (_, idx) => ({ kind, idx }));
}

/** About 5% of the value of the item at a time. */
export function stepMin(roll: StatFilterRoll, direction: 1 | -1): number {
  const smallest = roll.dp ? 0.1 : 1;
  const step = Math.max(smallest, Math.round(Math.abs(roll.value) * 0.05));
  const min = typeof roll.min === "number" ? roll.min : roll.value;
  return Number((min + step * direction).toFixed(2));
}
