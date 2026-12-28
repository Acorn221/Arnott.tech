import type { Axis, Layer, Move } from "./cube";
import type { CubeSnapshot, Order, Turn } from "./cube-log";
import { isState } from "./twist";

/** More than anyone ever sends, as going through them all takes a while */
const MAX_SNAPSHOT_TURNS = 1000;

export interface LayerDrag {
  axis: Axis;
  layer: Layer;
  angle: number;
}

/** Which way up everyone's looking at the cube */
export type View = [x: number, y: number, z: number, w: number];

/** How someone left it, and when, as it drifts around from there */
export interface LeftView extends Order {
  view: View;
  /** Tabs from before it drifted the same for everyone don't say */
  at?: number;
}

export type CubeMessage =
  | { type: "snapshot"; snapshot: CubeSnapshot }
  | { type: "turn"; session: string; turn: Turn }
  | { type: "drag"; drag: LayerDrag }
  | { type: "release" }
  | ({ type: "view" } & LeftView);

type Unknown<T> = { [K in keyof T]?: unknown } | null | undefined;

const isNumber = (n: unknown): n is number => Number.isFinite(n);

const isLayer = (value: unknown) => {
  const { axis, layer } = (value ?? {}) as { axis?: unknown; layer?: unknown };
  return [0, 1, 2].includes(axis as number) && [-1, 0, 1].includes(layer as number);
};

const isMove = (value: unknown): value is Move => {
  const move = value as Unknown<Move>;
  return isLayer(move) && Number.isInteger(move?.turns) && Math.abs(move?.turns as number) < 100;
};

const isOrder = (value: unknown) => {
  const order = value as Unknown<Turn>;
  return Number.isSafeInteger(order?.clock) && typeof order?.by === "string";
};

const isTurn = (value: unknown): value is Turn =>
  isOrder(value) && isMove((value as Turn).move);

const isSnapshot = (value: unknown): value is CubeSnapshot => {
  const snapshot = value as Unknown<CubeSnapshot>;
  const session = snapshot?.session as Unknown<CubeSnapshot["session"]>;
  return (
    typeof session?.id === "string" &&
    isNumber(session.startedAt) &&
    isState(snapshot?.base) &&
    isOrder(snapshot.folded) &&
    Array.isArray(snapshot.turns) &&
    snapshot.turns.length <= MAX_SNAPSHOT_TURNS &&
    snapshot.turns.every(isTurn)
  );
};

export const isLeftView = (value: unknown): value is LeftView => {
  const { view, at } = (value ?? {}) as Record<string, unknown>;
  return (
    isOrder(value) &&
    (at === undefined || isNumber(at)) &&
    Array.isArray(view) &&
    view.length === 4 &&
    view.every(isNumber) &&
    Math.abs(Math.hypot(...view) - 1) < 0.01
  );
};

const isMessage = (value: unknown): value is CubeMessage => {
  const message = value as Record<string, unknown> | null;
  switch (message?.type) {
    case "snapshot":
      return isSnapshot(message.snapshot);
    case "turn":
      return typeof message.session === "string" && isTurn(message.turn);
    case "drag":
      return isLayer(message.drag) && isNumber((message.drag as LayerDrag).angle);
    case "view":
      return isLeftView(message);
    default:
      return message?.type === "release";
  }
};

export const encode = (message: CubeMessage): ArrayBuffer =>
  new TextEncoder().encode(JSON.stringify(message)).buffer;

/** Returns null for anything that isn't a valid message */
export const decode = (data: ArrayBuffer): CubeMessage | null => {
  try {
    const message: unknown = JSON.parse(new TextDecoder().decode(data));
    return isMessage(message) ? message : null;
  } catch {
    return null;
  }
};
