import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from "three";

import { getTime } from "@/lib/sync/clock";

import { CUBIES } from "./cube";
import type { CubeController } from "./CubeController";

/**
 * What the pieces are up to:
 * - home: floating apart, until you reach for them
 * - whole: together
 * - away: all off the page
 */
export type Mode = "home" | "whole" | "away";

/** Where the middle of the cube goes on the page, and how big one piece is, in pixels */
export interface Spot {
  x: number;
  y: number;
  size: number;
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

export const random = (i: number, salt: number) => {
  const n = Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return n - Math.floor(n);
};
const wobble = (i: number, salt: number) => random(i, salt) * 2 - 1;
const clamp = (n: number) => MathUtils.clamp(n, 0, 1);
const smooth = (n: number) => MathUtils.smoothstep(n, 0, 1);

/** How far from neatly exploded to drifting everyone's cubes are, from 0 to 1 */
const getStyle = (time: number) => {
  const isLoose = Math.floor(time / STYLE_SECONDS) % 2 === 0;
  const change = clamp((time % STYLE_SECONDS) / STYLE_CHANGE_SECONDS);
  return { isLoose, looseness: isLoose ? change : 1 - change };
};

/** 0 for centers, 1 for edges and 2 for corners */
const KINDS = CUBIES.map((position) => position.filter(Boolean).length - 1);
/** Centers go on first, then edges, then corners */
const DELAYS = KINDS.map((kind, i) => (kind * 0.24 + random(i, 21) * 0.2) / 0.68);
const getTurn = (x: number, y: number, z: number) =>
  new Quaternion().setFromEuler(new Euler(x, y, z));

/** Moves something towards where it should be, and says when it's there */
const approach = (from: number, to: number, speed: number, seconds: number) => {
  const next = MathUtils.damp(from, to, speed, seconds);
  return Math.abs(next - to) < 0.002 ? to : next;
};

const createPiece = () => ({
  /** How far it's come apart, from 0 to 1 */
  apart: 1,
  away: 1,
  isHome: false,
});

/** Works out where each piece floats while it isn't part of the cube */
export class PiecePose {
  mode: Mode = "home";
  /** Someone's reaching for it, so it should come together */
  isNear = false;
  /** Someone's moving it, maybe on another computer */
  isInUse = false;
  canAnimate = true;
  spot: Spot = { x: 0, y: 0, size: 100 };
  page = { width: 1, height: 1 };
  /** Small give in the whole cube as pieces click on */
  readonly kick = new Vector3();
  /** Where the core is, from the middle of the cube */
  readonly core = new Vector3();

  private kickSpeed = new Vector3();
  private progress = 1;
  private time = 0;
  /** From 0 when neatly exploded to 1 when drifting */
  private looseness = 1;
  private isLoose = true;
  private coreAway = 1;
  private pieces = CUBIES.map(createPiece);
  /** Null for pieces that are where they belong */
  private matrices: (Matrix4 | null)[] = CUBIES.map(() => new Matrix4());

  /** How far a point on the page is from the middle of the cube, in pieces */
  getDistance(x: number, y: number) {
    return Math.hypot(x - this.spot.x, y - this.spot.y) / this.spot.size;
  }

  /** Every piece is where it belongs, so layers can turn */
  get isWhole() {
    return this.matrices.every((matrix) => matrix === null);
  }

  /** Every piece is off the page */
  get isHidden() {
    return this.pieces.every(({ away }) => away === 1);
  }

  /** There's nothing left on the page to draw */
  get isGone() {
    return this.mode === "away" && this.isHidden;
  }

  /** For when the whole cube has slid off the page */
  hide() {
    this.coreAway = 1;
    for (const piece of this.pieces) Object.assign(piece, { away: 1, isHome: false });
  }

  /** Puts it together out of sight, ready to slide onto the page */
  private gather() {
    this.progress = 0;
    this.coreAway = 0;
    for (const piece of this.pieces) Object.assign(piece, { away: 0, isHome: true });
  }

  get isWanted() {
    return this.isNear || this.isInUse;
  }

  get canOpenWorlds() {
    return this.mode !== "away" && this.isWanted && this.isWhole;
  }

  /** How to move a piece from where it belongs */
  getMatrix(i: number) {
    return this.matrices[i];
  }

  /** How far a piece is from its neighbours, from 0 to 1 */
  getApart(i: number) {
    const { apart, away } = this.pieces[i];
    return clamp(Math.max(apart, away) * 3);
  }

  /** How much a center has let go of its spring, from 0 to 1, as they don't stretch across the page */
  getLetGo(i: number) {
    return smooth(Math.max(this.pieces[i].away, this.coreAway) * 6);
  }

  /** How much light reaches the core */
  get exposure() {
    return this.pieces.reduce((sum, _, i) => sum + this.getApart(i), 0) / this.pieces.length;
  }

  private stepProgress(seconds: number) {
    const goal = this.mode === "home" && !this.isWanted ? 1 : 0;
    if (!this.canAnimate) this.progress = goal;
    else {
      const change = goal ? seconds / APART_SECONDS : -seconds / TOGETHER_SECONDS;
      this.progress = clamp(this.progress + change);
    }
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
    const distance = SPREAD + MathUtils.lerp(breath, drift, looseness);
    const position = center.clone().multiplyScalar(distance).applyQuaternion(view);

    const amount = (isCenter ? 0.16 : 0.62) * looseness;
    const sway = 0.12 * looseness;
    const tumble = getTurn(
      wobble(i, 6) * amount + bob(41) * sway,
      wobble(i, 7) * amount + bob(43) * sway,
      wobble(i, 8) * amount + bob(45) * sway,
    );
    // Around the piece's own axes, so it doesn't jump as a turn finishes
    const turn = view.clone().multiply(own).multiply(tumble).multiply(own.clone().invert());
    return { position, turn, distance };
  }

  /** Returns whether there's more to come */
  step(
    controller: CubeController,
    view: Quaternion,
    lift: number,
    areWorldsOpen: boolean,
    seconds: number,
    now = getTime(),
  ) {
    // Only depends on the time, so it's the same for everyone
    if (this.canAnimate) {
      this.time = now / 1000;
      Object.assign(this, getStyle(this.time));
    }
    // Stays whole until the worlds have closed, whatever it's about to do
    if (!areWorldsOpen) this.stepProgress(seconds);
    const mode = areWorldsOpen ? "home" : this.mode;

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

    const isArriving = mode === "whole" && this.isHidden;
    if (isArriving) this.gather();
    // If it's whole it slides off instead, so its pieces don't fly over the words
    const isAway = mode === "away" && (this.isHidden || !this.isWhole);
    this.coreAway = move(this.coreAway, isAway, isAway ? 3 : 4.5);
    this.core.set(0, -outside * this.coreAway ** 2, 0).applyQuaternion(view.clone().invert());

    for (const [i, piece] of this.pieces.entries()) {
      const { position, axes } = controller.pieces[i];
      const center = new Vector3(...position);
      // Slow to leave where it is, then pulled in faster and faster
      const progress = clamp(this.progress * (1 + STAGGER) - DELAYS[i] * STAGGER);
      piece.apart = 1 - (1 - progress) ** 3;
      piece.away = move(piece.away, isAway, 2.6 + random(i, 24) * 1.8);

      if (!piece.apart && !piece.away) {
        const home = center.applyMatrix4(toPage);
        if (!piece.isHome && this.canAnimate) this.kickSpeed.addScaledVector(home, -0.11);
        piece.isHome = true;
        this.matrices[i] = null;
        continue;
      }
      piece.isHome = false;

      const at = center.clone().applyMatrix4(toPage);
      const turn = view.clone();

      if (piece.apart > 0) {
        const [x, y, z] = axes.map((axis) => new Vector3(...axis));
        const own = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
        const floating = this.getFloating(i, center, view, own);
        if (KINDS[i] === 0) {
          // Slides off the core before it leans over on its spring, which bends halfway along
          turn.slerp(floating.turn, smooth(piece.apart * 2 - 1));
          const distance = MathUtils.lerp(1, floating.distance, piece.apart);
          const outwards = center.clone().applyQuaternion(view);
          const leaning = center.clone().applyQuaternion(turn);
          at.addScaledVector(outwards, distance / 2 - 1).addScaledVector(leaning, distance / 2);
        } else {
          // Swings in on a slight curve instead of a straight line
          const curve = Math.sin(piece.apart * Math.PI) * 0.14 * this.looseness;
          const side = new Vector3(-at.y, at.x, 0).multiplyScalar(curve);
          at.lerp(floating.position, piece.apart).add(side);
          turn.slerp(floating.turn, smooth(piece.apart * 1.15));
        }
      }
      if (piece.away > 0) {
        const out = new Vector3(at.x + wobble(i, 25) * 0.8, at.y + wobble(i, 26) * 0.8, 0);
        at.addScaledVector(out.normalize(), piece.away ** 2 * outside);
        turn.multiply(getTurn(wobble(i, 27) * piece.away * 3, wobble(i, 28) * piece.away * 3, 0));
      }
      this.matrices[i] = new Matrix4()
        .compose(at, turn, new Vector3(1, 1, 1))
        .multiply(new Matrix4().makeTranslation(center.negate()))
        .premultiply(toGroup);
    }

    if (this.isGone) return false;
    const isFloating = this.canAnimate && !this.isWhole;
    return isArriving || isFloating || this.kickSpeed.lengthSq() > 0;
  }
}
