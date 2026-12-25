export type Axis = 0 | 1 | 2;
export type Layer = -1 | 0 | 1;
export type Vec = [number, number, number];

/** Turns are quarter turns, anticlockwise when looking down the axis at the cube */
export interface Move {
  axis: Axis;
  layer: Layer;
  turns: number;
}

export interface Sticker {
  position: Vec;
  normal: Vec;
}

const FACES: { color: string; normal: Vec }[] = [
  { color: "R", normal: [1, 0, 0] },
  { color: "O", normal: [-1, 0, 0] },
  { color: "W", normal: [0, 1, 0] },
  { color: "Y", normal: [0, -1, 0] },
  { color: "G", normal: [0, 0, 1] },
  { color: "B", normal: [0, 0, -1] },
];

const COORDS = [-1, 0, 1];

export const CUBIES: Vec[] = COORDS.flatMap((x) =>
  COORDS.flatMap((y) => COORDS.map((z): Vec => [x, y, z])),
).filter((position) => position.some((n) => n !== 0));

export const STICKERS: Sticker[] = FACES.flatMap(({ normal }) =>
  CUBIES.filter((position) =>
    normal.every((n, axis) => n === 0 || position[axis] === n),
  ).map((position) => ({ position, normal })),
);

/** One letter per sticker, in the order of STICKERS */
export const SOLVED = FACES.map(({ color }) => color.repeat(9)).join("");

const SORTED = [...SOLVED].sort().join("");

export const rotate = ([x, y, z]: Vec, axis: Axis, turns: number): Vec => {
  if (turns === 0) return [x, y, z];
  const next: Vec[] = [
    [x, -z, y],
    [z, y, -x],
    [-y, x, z],
  ];
  return rotate(next[axis], axis, turns - 1);
};

const key = (position: Vec, normal: Vec) =>
  [...position, ...normal].map((n) => n + 1).join("");

const STICKER_INDEX = new Map(
  STICKERS.map(({ position, normal }, i) => [key(position, normal), i]),
);

export const getStickerIndex = (position: Vec, normal: Vec) =>
  STICKER_INDEX.get(key(position, normal)) ?? 0;

export const applyMove = (state: string, { axis, layer, turns }: Move) => {
  const quarters = ((turns % 4) + 4) % 4;
  const next = [...state];
  STICKERS.forEach(({ position, normal }, i) => {
    if (position[axis] !== layer) return;
    const to = getStickerIndex(
      rotate(position, axis, quarters),
      rotate(normal, axis, quarters),
    );
    next[to] = state[i];
  });
  return next.join("");
};

/** Whether something could be a cube, with the right number of each sticker */
export const isState = (value: unknown): value is string =>
  typeof value === "string" && [...value].sort().join("") === SORTED;

/** Each face is one colour, whichever way up the cube is */
export const isSolved = (state: string) => /^(?:(.)\1{8}){6}$/.test(state);

export const invert = (moves: Move[]): Move[] =>
  moves.map((move) => ({ ...move, turns: -move.turns })).reverse();

export const scramble = (length = 25) => {
  let state = SOLVED;
  for (let i = 0; i < length; i++) {
    state = applyMove(state, {
      axis: Math.floor(Math.random() * 3) as Axis,
      layer: Math.random() < 0.5 ? -1 : 1,
      turns: 1 + Math.floor(Math.random() * 3),
    });
  }
  return state;
};
