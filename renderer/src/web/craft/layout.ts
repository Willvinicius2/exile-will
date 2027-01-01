import { rectOfPlace, type Place } from "../overlay/placement";
import type { BenchMaterial } from "./bench";

/** The item takes the middle of the grid, the materials go around it. */
export const COLUMNS = 8;
export const ROWS = 8;

export interface Cell {
  column: number;
  row: number;
}

const line = (length: number, cellOf: (i: number) => Cell): Cell[] =>
  Array.from({ length }, (_, i) => cellOf(i));

/** Around the item, clockwise from the top. */
const INNER: Cell[][] = [
  line(6, (i) => ({ column: i + 2, row: 1 })),
  line(6, (i) => ({ column: 7, row: i + 2 })),
  line(6, (i) => ({ column: i + 2, row: 8 })),
  line(6, (i) => ({ column: 2, row: i + 2 })),
];
/** Only when there are too many materials for the inner ones. */
const OUTER: Cell[][] = [
  line(8, (i) => ({ column: 1, row: i + 1 })),
  line(8, (i) => ({ column: 8, row: i + 1 })),
];
export const CAPACITY = [...INNER, ...OUTER].flat().length;

/** One slot of the stash. More than one material when they share it. */
export interface Slot extends Cell {
  materials: BenchMaterial[];
}

function groupsOf(materials: BenchMaterial[]): BenchMaterial[][] {
  const groups = new Map<string, BenchMaterial[]>();
  for (const material of materials) {
    const key = material.group ?? material.ref;
    const group = groups.get(key);
    if (group) group.push(material);
    else groups.set(key, [material]);
  }
  return [...groups.values()];
}

const GRADES = ["Lesser", "Greater", "Perfect"];
/** The one without a word in the name is between Lesser and Greater. */
function gradeIndex({ ref }: BenchMaterial) {
  const index = GRADES.indexOf(ref.split(" ")[0]);
  return index === -1 ? 0.5 : index;
}

/**
 * Materials of a group stay side by side. When the tab has more than what
 * fits, like the essences, each group shares one slot.
 */
export function arrange(materials: BenchMaterial[]): {
  slots: Slot[];
  empty: Cell[];
} {
  const groups = groupsOf(materials);
  const blocks: BenchMaterial[][][] =
    materials.length > CAPACITY
      ? groups.map((group) => [
          group.sort((a, b) => gradeIndex(a) - gradeIndex(b)),
        ])
      : groups.map((group) => group.map((material) => [material]));

  const count = blocks.reduce((sum, block) => sum + block.length, 0);
  const inner = INNER.map((cells) => [...cells]);
  const outer = OUTER.map((cells) => [...cells]);
  const place = (sides: Cell[][]) => {
    const slots: Slot[] = [];
    for (const block of blocks) {
      const side = sides.find((cells) => cells.length >= block.length);
      for (const shared of block) {
        const cell = (side ?? sides.find((cells) => cells.length))?.shift();
        if (cell) slots.push({ ...cell, materials: shared });
      }
    }
    return slots;
  };
  // the outer ones stay empty while the others are enough
  const slots =
    count <= INNER.flat().length ? place(inner) : place([...inner, ...outer]);
  return { slots, empty: [...inner, ...outer].flat() };
}

const WIDTH_REM = 108;
const HEIGHT_REM = 62;
export const EDGE_GAP = 12;
export const CENTER: Place = { x: 0.5, y: 0.5 };

/**
 * As big as the window allows, unless the player wants it smaller.
 * @param percent of the biggest size that fits
 */
export function benchRect(rem: number, place = CENTER, percent = 100) {
  const width = WIDTH_REM * rem;
  const height = HEIGHT_REM * rem;
  const scale =
    (percent / 100) *
    Math.min(
      (window.innerWidth - EDGE_GAP * 2) / width,
      (window.innerHeight - EDGE_GAP * 2) / height,
    );
  const { x, y } = rectOfPlace(
    place,
    { width: width * scale, height: height * scale },
    { width: window.innerWidth, height: window.innerHeight },
    EDGE_GAP,
  );
  return { scale, width, height, x, y };
}
