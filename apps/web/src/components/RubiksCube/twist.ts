import { applyMove, CUBIES, getStickerIndex, isSolved, SOLVED, STICKERS, type Vec } from "./cube";

const SIZE = SOLVED.length;
const SORTED = [...SOLVED].sort().join("");

const countZeros = (position: Vec) => position.filter((n) => n === 0).length;

const getSticker = (position: Vec, axis: number) =>
  getStickerIndex(position, position.map((n, i) => (i === axis ? n : 0)) as Vec);

/** Each corner's stickers the same way round, starting from the top or bottom */
const CORNERS = CUBIES.filter((position) => countZeros(position) === 0).map((position) => {
  const [x, y, z] = position;
  const axes = x * y * z > 0 ? [1, 0, 2] : [1, 2, 0];
  return axes.map((axis) => getSticker(position, axis));
});

/** Each edge's stickers, starting from the top or bottom, or else the front or back */
const EDGES = CUBIES.filter((position) => countZeros(position) === 1).map((position) =>
  [1, 2, 0].filter((axis) => position[axis] !== 0).map((axis) => getSticker(position, axis)),
);

const CENTERS = STICKERS.flatMap(({ position }, i) => (countZeros(position) === 2 ? [i] : []));

const turnWhole = (state: string, axis: 0 | 1 | 2) =>
  ([-1, 0, 1] as const).reduce((next, layer) => applyMove(next, { axis, layer, turns: 1 }), state);

/** Turns the whole cube until its centers are where they started, or null if they can't be */
const straighten = (state: string): string | null => {
  const seen = new Set([state]);
  for (const next of seen) {
    if (CENTERS.every((i) => next[i] === SOLVED[i])) return next;
    seen.add(turnWhole(next, 0)).add(turnWhole(next, 1));
  }
  return null;
};

const shift = <T>(items: T[], by: number) => [...items.slice(by), ...items.slice(0, by)];

/** Which piece is in each place and how far round it is, or null if any aren't real */
const findPieces = (state: string, places: number[][], firsts: string) => {
  const names = places.map((stickers) => stickers.map((i) => SOLVED[i]).join(""));
  const pieces = places.map((stickers) => {
    const colors = stickers.map((i) => state[i]);
    const priority = [...firsts].find((color) => colors.includes(color)) ?? "";
    const turn = colors.indexOf(priority);
    return { piece: names.indexOf(shift(colors, turn).join("")), turn };
  });
  const isReal = names.every((_, i) => pieces.some(({ piece }) => piece === i));
  if (!isReal) return null;

  let swaps = 0;
  pieces.forEach(({ piece }, i) => {
    for (const later of pieces.slice(i + 1)) if (later.piece < piece) swaps++;
  });
  return { swaps, turns: pieces.reduce((sum, { turn }) => sum + turn, 0) };
};

/**
 * How far round its corners are twisted in total: 0 if it can be solved, or 1 or 2 if
 * someone's twisted one. Null if you couldn't get to it without taking a cube apart.
 */
export const getTwist = (state: unknown): 0 | 1 | 2 | null => {
  if (typeof state !== "string" || state.length !== SIZE) return null;
  if ([...state].sort().join("") !== SORTED) return null;
  const straight = straighten(state);
  if (!straight) return null;
  const corners = findPieces(straight, CORNERS, "WY");
  const edges = findPieces(straight, EDGES, "WYGB");
  if (!corners || !edges) return null;
  if (edges.turns % 2 !== 0 || corners.swaps % 2 !== edges.swaps % 2) return null;
  return (corners.turns % 3) as 0 | 1 | 2;
};

/** Whether something's a real cube, even if someone's twisted a corner */
export const isState = (value: unknown): value is string => getTwist(value) !== null;

export const twistCorner = (state: string, corner: number, by: number) => {
  const stickers = CORNERS[corner];
  const next = [...state];
  shift(stickers, by).forEach((from, i) => (next[stickers[i]] = state[from]));
  return next.join("");
};

/** How many stickers match the center of their face */
const countMatches = (state: string) =>
  [...state].filter((color, i) => color === state[CENTERS[Math.floor(i / 9)]]).length;

/** Twists back whichever corner leaves it the most solved */
export const untwist = (state: string) => {
  if (getTwist(state) === 0) return state;
  const [best] = CORNERS.flatMap((_, corner) => [1, 2].map((by) => twistCorner(state, corner, by)))
    .filter((next) => getTwist(next) === 0)
    .sort((a, b) => Number(isSolved(b)) - Number(isSolved(a)) || countMatches(b) - countMatches(a));
  return best ?? state;
};
