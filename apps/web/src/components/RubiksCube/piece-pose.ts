import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from "three";

import { CUBIES } from "./cube";
import type { CubeController } from "./CubeController";

/**
 * What the pieces are up to:
 * - home: floating apart, until you reach for them
 * - list: together, apart from one beside each row
 * - single: one on its own
 * - away: all off the page
 */
export type Mode = "home" | "list" | "single" | "away";

/** Where the middle of the cube goes on the page, and how big one piece is, in pixels */
export interface Spot {
  x: number;
  y: number;
  size: number;
}

/** A row on the page that a piece sits beside */
export interface Row {
  index: number;
  x: number;
  y: number;
  isActive: boolean;
}

export const CAMERA = { height: 0.4, distance: 12.8 };

const TOGETHER_SECONDS = 0.95;
const APART_SECONDS = 1.5;
/** How much of coming together is spent waiting for others to go first */
const STAGGER = 0.5;
/** How long it stays neatly exploded, or drifting, before changing to the other */
const STYLE_SECONDS = 9;
const STYLE_CHANGE_SECONDS = 2.6;
const SPREAD = 1.78;
const ROW_SIZE_PX = { resting: 27, active: 34 };
/** How far in front of the cube pieces beside rows are, so it doesn't cover them */
const ROW_DEPTH = 2;
const SINGLE_SCALE = 2.3;

const random = (i: number, salt: number) => {
  const n = Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return n - Math.floor(n);
};
const wobble = (i: number, salt: number) => random(i, salt) * 2 - 1;
const clamp = (n: number) => MathUtils.clamp(n, 0, 1);
const smooth = (n: number) => MathUtils.smoothstep(n, 0, 1);

/** 0 for centers, 1 for edges and 2 for corners */
const KINDS = CUBIES.map((position) => position.filter(Boolean).length - 1);
/** Centers go on first, then edges, then corners */
const DELAYS = KINDS.map((kind, i) => (kind * 0.24 + random(i, 21) * 0.2) / 0.68);
/** Any more rows than this share, or there wouldn't be much of the cube left */
export const MAX_ROWS = 12;
/** Which piece goes beside each row, starting with corners as they have the most colours */
const ROW_PIECES = [2, 1].flatMap((kind) =>
  CUBIES.map((_, i) => i).filter((i) => KINDS[i] === kind),
).slice(0, MAX_ROWS);

const getTurn = (x: number, y: number, z: number) =>
  new Quaternion().setFromEuler(new Euler(x, y, z));

/** Turns a piece's coloured sides towards something */
const face = (center: Vector3, x: number, y: number, z: number) =>
  new Quaternion().setFromUnitVectors(
    center.clone().normalize(),
    new Vector3(x, y, z).normalize(),
  );

/** Moves something towards where it should be, and says when it's there */
const approach = (from: number, to: number, speed: number, seconds: number) => {
  const next = MathUtils.damp(from, to, speed, seconds);
  return Math.abs(next - to) < 0.002 ? to : next;
};

const createPiece = () => ({
  /** How far it's come apart, from 0 to 1 */
  apart: 1,
  listed: 0,
  single: 0,
  away: 1,
  row: { index: -1, x: 0, y: 0, isActive: false } as Row,
  /** How far it still has to go since it changed rows, in pixels */
  hop: 0,
  spin: 0,
  isHome: false,
  /** Turn that shows its colours, from when it was last picked */
  facing: null as Quaternion | null,
});

/** Works out where each piece floats while it isn't part of the cube */
export class PiecePose {
  mode: Mode = "home";
  /** Which row's piece is on its own */
  single = 0;
  /** Someone's reaching for it, so it should come together */
  isNear = false;
  canAnimate = true;
  spot: Spot = { x: 0, y: 0, size: 100 };
  page = { width: 1, height: 1 };
  rows = new Map<number, Row>();
  /** Small give in the whole cube as pieces click on */
  readonly kick = new Vector3();
  /** Where the core is, from the middle of the cube */
  readonly core = new Vector3();

  private kickSpeed = new Vector3();
  private progress = 1;
  private time = 0;
  private styleTime = 0;
  /** From 0 when neatly exploded to 1 when drifting */
  private looseness = 1;
  private isLoose = true;
  private coreAway = 1;
  private pieces = CUBIES.map(createPiece);
  /** Null for pieces that are where they belong */
  private matrices: (Matrix4 | null)[] = CUBIES.map(() => new Matrix4());

  /** Every piece is where it belongs, so layers can turn */
  get isWhole() {
    return this.matrices.every((matrix) => matrix === null);
  }

  /** There's nothing left on the page to draw */
  get isGone() {
    return this.mode === "away" && this.pieces.every(({ away }) => away === 1);
  }

  get canOpenWorlds() {
    return this.mode === "home" && this.isNear && this.isWhole;
  }

  /** How to move a piece from where it belongs */
  getMatrix(i: number) {
    return this.matrices[i];
  }

  /** How far a piece is from its neighbours, from 0 to 1 */
  getApart(i: number) {
    const { apart, listed, single, away } = this.pieces[i];
    return clamp(Math.max(apart, listed, single, away) * 3);
  }

  /** How much a center has let go of its spring, from 0 to 1, as they don't stretch across the page */
  getLetGo(i: number) {
    return smooth(Math.max(this.pieces[i].away, this.coreAway) * 6);
  }

  /** How much light reaches the core */
  get exposure() {
    return this.pieces.reduce((sum, _, i) => sum + this.getApart(i), 0) / this.pieces.length;
  }

  /** From pixels on the page to the cube's units, where its middle is 0 */
  private toWorld(x: number, y: number, z: number) {
    const at = new Vector3(x - this.spot.x, this.spot.y - y, 0).divideScalar(this.spot.size);
    return at.lerp(new Vector3(0, CAMERA.height, CAMERA.distance), z / CAMERA.distance);
  }

  /**
   * Things near the edge of the page are seen from the side, which stretches them.
   * This leans a piece the other way, so it looks like it's straight ahead.
   */
  private straighten(at: Vector3, amount: number) {
    const depth = CAMERA.distance - at.z;
    const lean = new Matrix4().makeShear(0, 0, 0, 0, (-at.x / depth) * amount, ((CAMERA.height - at.y) / depth) * amount);
    return new Matrix4()
      .makeTranslation(at)
      .multiply(lean)
      .multiply(new Matrix4().makeTranslation(at.clone().negate()));
  }

  private stepProgress(seconds: number) {
    const goal = this.mode === "home" && !this.isNear ? 1 : 0;
    // Comes apart the other way each time
    if (goal === 1 && this.progress === 0) this.changeStyle();
    if (!this.canAnimate) this.progress = goal;
    else {
      const change = goal ? seconds / APART_SECONDS : -seconds / TOGETHER_SECONDS;
      this.progress = clamp(this.progress + change);
    }
  }

  private changeStyle() {
    this.isLoose = !this.isLoose;
    this.styleTime = 0;
    // Nobody can see it change while it's together
    if (this.progress === 0) this.looseness = Number(this.isLoose);
  }

  private stepStyle(seconds: number) {
    if (!this.canAnimate) {
      this.looseness = Number(this.isLoose);
      return;
    }
    if (this.progress === 1 && this.mode === "home") this.styleTime += seconds;
    if (this.styleTime > STYLE_SECONDS) this.changeStyle();
    const change = seconds / STYLE_CHANGE_SECONDS;
    this.looseness = clamp(this.looseness + (this.isLoose ? change : -change));
  }

  /** Where a piece floats while the cube's apart */
  private getFloating(i: number, center: Vector3, view: Quaternion, own: Quaternion) {
    const bob = (salt: number) =>
      Math.sin(this.time * (0.5 + random(i, salt) * 0.45) + random(i, salt + 1) * Math.PI * 2);
    const order = this.isLoose ? DELAYS[i] : 1 - DELAYS[i];
    const looseness = smooth(this.looseness * (1 + STAGGER) - order * STAGGER);
    const isCenter = KINDS[i] === 0;

    const breath = Math.sin(this.time * 0.7) * 0.05;
    const drift = (isCenter ? -0.14 : 0.04) + wobble(i, 12) * 0.2 + bob(47) * 0.05;
    const position = center
      .clone()
      .multiplyScalar(SPREAD + MathUtils.lerp(breath, drift, looseness))
      .applyQuaternion(view);

    const amount = (isCenter ? 0.16 : 0.62) * looseness;
    const sway = 0.12 * looseness;
    const tumble = getTurn(
      wobble(i, 6) * amount + bob(41) * sway,
      wobble(i, 7) * amount + bob(43) * sway,
      wobble(i, 8) * amount + bob(45) * sway,
    );
    // Around the piece's own axes, so it doesn't jump as a turn finishes
    const turn = view.clone().multiply(own).multiply(tumble).multiply(own.clone().invert());
    return { position, turn };
  }

  /** Returns whether there's more to come */
  step(controller: CubeController, view: Quaternion, lift: number, areWorldsOpen: boolean, seconds: number) {
    if (this.canAnimate) this.time += seconds;
    // Stays whole until the worlds have closed, whatever it's about to do
    if (!areWorldsOpen) this.stepProgress(seconds);
    const mode = areWorldsOpen ? "home" : this.mode;
    this.stepStyle(seconds);

    this.kickSpeed.addScaledVector(this.kick, -420 * seconds).multiplyScalar(Math.exp(-16 * seconds));
    this.kick.addScaledVector(this.kickSpeed, seconds);
    if (this.kick.length() + this.kickSpeed.length() < 0.0005) {
      this.kick.set(0, 0, 0);
      this.kickSpeed.set(0, 0, 0);
    }

    const toPage = new Matrix4().compose(
      this.kick.clone().setY(this.kick.y + lift),
      view,
      new Vector3(1, 1, 1),
    );
    const toGroup = toPage.clone().invert();
    /** Far enough to be off the page from anywhere on it */
    const outside = (Math.hypot(this.page.width, this.page.height) / this.spot.size) * 1.15 + 3;
    const move = (from: number, isThere: boolean, speed: number) =>
      this.canAnimate ? approach(from, Number(isThere), speed, seconds) : Number(isThere);

    const isCoreAway = mode === "single" || mode === "away";
    this.coreAway = move(this.coreAway, isCoreAway, isCoreAway ? 3 : 4.5);
    this.core.set(0, -outside * this.coreAway ** 2, 0).applyQuaternion(view.clone().invert());

    for (const [i, piece] of this.pieces.entries()) {
      const { position, axes } = controller.pieces[i];
      const center = new Vector3(...position);
      const place = ROW_PIECES.indexOf(i);
      const row = mode === "list" ? this.rows.get(place) : undefined;
      const isSingle = mode === "single" && place === this.single;
      const isAway = mode === "away" || (mode === "single" && !isSingle);
      if (row) {
        if (row.index !== piece.row.index && piece.listed > 0) piece.hop += piece.row.y - row.y;
        piece.row = row;
      }
      piece.hop = this.canAnimate ? MathUtils.damp(piece.hop, 0, 5, seconds) : 0;
      if (isSingle && piece.single === 0) piece.facing = null;

      // Slow to leave where it is, then pulled in faster and faster
      const progress = clamp(this.progress * (1 + STAGGER) - DELAYS[i] * STAGGER);
      piece.apart = 1 - (1 - progress) ** 3;
      piece.listed = move(piece.listed, row !== undefined, 3.2 + random(i, 23) * 2);
      piece.single = move(piece.single, isSingle, 4);
      piece.away = move(piece.away, isAway, 2.6 + random(i, 24) * 1.8);

      if (!piece.apart && !piece.listed && !piece.single && !piece.away) {
        const home = center.applyMatrix4(toPage);
        if (!piece.isHome && this.canAnimate) this.kickSpeed.addScaledVector(home, -0.11);
        piece.isHome = true;
        this.matrices[i] = null;
        continue;
      }
      piece.isHome = false;

      const at = center.clone().applyMatrix4(toPage);
      const turn = view.clone();
      let scale = 1;

      if (piece.apart > 0) {
        const [x, y, z] = axes.map((axis) => new Vector3(...axis));
        const own = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
        const floating = this.getFloating(i, center, view, own);
        // Swings in on a slight curve instead of a straight line
        const curve = Math.sin(piece.apart * Math.PI) * 0.14 * this.looseness;
        const side = new Vector3(-at.y, at.x, 0).multiplyScalar(curve);
        at.lerp(floating.position, piece.apart).add(side);
        turn.slerp(floating.turn, smooth(piece.apart * 1.15));
      }
      if (piece.listed > 0) {
        const amount = smooth(piece.listed);
        const { x, y, isActive } = piece.row;
        if (this.canAnimate) piece.spin += seconds * (isActive ? 3.2 : 0.35);
        const size = (isActive ? ROW_SIZE_PX.active : ROW_SIZE_PX.resting) / this.spot.size;
        const spun = getTurn(0, 0, piece.spin + place * 0.7).multiply(face(center, 0, 0.12, 1));
        at.lerp(this.toWorld(x, y + piece.hop, ROW_DEPTH), amount);
        turn.slerp(spun, amount);
        scale += (size * (1 - ROW_DEPTH / CAMERA.distance) - scale) * amount;
      }
      if (piece.away > 0) {
        const out = new Vector3(at.x + wobble(i, 25) * 0.8, at.y + wobble(i, 26) * 0.8, 0);
        at.addScaledVector(out.normalize(), piece.away ** 2 * outside);
        turn.multiply(getTurn(wobble(i, 27) * piece.away * 3, wobble(i, 28) * piece.away * 3, 0));
      }
      if (piece.single > 0) {
        const amount = smooth(piece.single);
        // Colours first, then it turns with the cube
        piece.facing ??= view.clone().invert().multiply(face(center, 0.12, 0.2, 1));
        at.lerp(new Vector3(0, lift * 2, 0), amount);
        turn.slerp(view.clone().multiply(piece.facing), amount);
        scale += (SINGLE_SCALE - scale) * amount;
      }

      this.matrices[i] = new Matrix4()
        .compose(at, turn, new Vector3(scale, scale, scale))
        .multiply(new Matrix4().makeTranslation(center.negate()));
      if (piece.listed > 0) this.matrices[i]?.premultiply(this.straighten(at, smooth(piece.listed)));
      this.matrices[i]?.premultiply(toGroup);
    }

    if (this.isGone) return false;
    const isFloating = this.canAnimate && !this.isWhole;
    return isFloating || this.kickSpeed.lengthSq() > 0;
  }
}
