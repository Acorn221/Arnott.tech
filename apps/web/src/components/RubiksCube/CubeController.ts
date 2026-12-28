import { type Camera, MathUtils, Quaternion, Vector2, Vector3 } from "three";

import { getTime } from "@/lib/sync/clock";

import {
  applyMove,
  type Axis,
  CUBIES,
  isSolved,
  type Layer,
  MIN_SOLVE_TURNS,
  type Move,
  rotate,
  type Vec,
} from "./cube";
import { getDrift, IN_USE_SECONDS } from "./drift";
import type { LayerDrag, View } from "./messages";

const QUARTER = Math.PI / 2;
const HALF_SIZE = 1.5;
/** How far a pointer moves before we decide which layer it's turning */
const DEAD_ZONE_PX = 5;
/** How strongly a layer clings to each quarter turn while being dragged, 0 to 1 */
const DETENT = 0.3;
const FLICK_SECONDS = 0.16;
const VELOCITY_WINDOW_MS = 80;
const START = { yaw: -1.25, pitch: 0.46 };
const ORBIT_SPEED = 0.0075;
const ORBIT_FRICTION = 4;
const SPRING = { dragged: 1500, remote: 420 };
const MAX_BACKLOG = 25;
const FOLLOW_SPEED = 28;
const VIEW_SPEED = 16;
/** For catching up with where it's drifted to since we stopped it, which can be a long way */
const CATCH_UP = { speed: 3, max: 1.5 };
/** How quickly it stops under the mouse */
const HOLD_SPEED = 6;
/** How often to say we've still got hold of it */
const HOLDING_MS = 1000;
const DAMPING_RATIO = 0.74;
const STEP_SECONDS = 1 / 240;
const SOLVED_SPIN = { delay: 0.12, seconds: 2.1, stagger: 0.17, lift: 0.14 };

interface Turning {
  axis: Axis;
  layer: Layer;
  /** Angle away from where the state says the layer is */
  angle: number;
  velocity: number;
  stiffness: number;
}

/** Where a real piece has got to, so its scratches go with it */
interface Piece {
  position: Vec;
  /** Where its own x, y and z axes now point */
  axes: [Vec, Vec, Vec];
}

interface Hit {
  point: Vector3;
  normal: Vector3;
}

type Drag =
  | { type: "orbit"; last: Vector2; lastTime: number }
  | { type: "pending"; start: Vector2; hit: Hit }
  | {
      type: "turn";
      start: Vector2;
      axis: Axis;
      layer: Layer;
      /** Screen direction that turns the layer, in radians per pixel */
      direction: Vector2;
      samples: { time: number; angle: number }[];
    };

const SOLVED_SPREAD = 0.6;

const easeInOut = (x: number) => {
  const t = MathUtils.clamp(x, 0, 1);
  return t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2;
};

/** A flick finishes the quarter turn it's in, but never spills into another */
const chooseTurns = (angle: number, velocity: number) => {
  const nearest = Math.round(angle / QUARTER);
  const thrown = Math.round((angle + velocity * FLICK_SECONDS) / QUARTER);
  const direction = Math.sign(thrown - nearest);
  const isFirst = nearest === 0;
  const isPast = (angle / QUARTER - nearest) * direction > 0.2;
  return isFirst || isPast ? nearest + direction : nearest;
};

const SOLVED_END =
  SOLVED_SPIN.delay + SOLVED_SPIN.stagger * 2 + SOLVED_SPIN.seconds;

/** Solving it again sooner than this goes straight to the worlds inside */
export const CELEBRATE_EVERY_MS = 5 * 60 * 1000;

/** When the worlds inside start to open, while the pieces are still on their way back */
const OPEN_TIME = SOLVED_END * 0.5;

const axisVector = (axis: Axis) => new Vector3().setComponent(axis, 1);

export class CubeController {
  readonly orientation = new Quaternion();
  /** Small counter-twist of the whole cube, which makes the layers feel heavy */
  lean = 0;
  leanAxis: Axis = 0;
  turning: Turning | null = null;
  onMove: ((move: Move) => void) | null = null;
  /** Called with null when a layer is let go without turning it */
  onDrag: ((drag: LayerDrag | null) => void) | null = null;
  /** Called with when it was, as we turn the whole cube around or hold it still */
  onView: ((view: View, at: number) => void) | null = null;
  onChange: (() => void) | null = null;
  onLockChange: (() => void) | null = null;
  /** Called when we solve it ourselves, not when someone else does */
  onSolve: (() => void) | null = null;

  /** Height of the whole cube above its resting place */
  lift = 0;
  /** In the order of CUBIES */
  readonly pieces = CUBIES.map(
    (position): Piece => ({
      position,
      axes: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
    }),
  );
  /** Whether its pieces are in place, as layers can't be seen turning until then */
  isTogether = true;
  private restTime = Infinity;
  private isHovered = false;
  private wasLocked = false;

  private isVisible = false;
  private canIdle = false;
  /** Which way up it was last left, by anyone, which it drifts around from */
  private left = { view: new Quaternion(), at: 0 };
  /** How far we're showing it from where everyone else sees it */
  private readonly offset = new Quaternion();
  private liftOffset = 0;
  private idleLift = 0;
  private isOffsetStale = false;
  /** Stays where it is until we've finished with it */
  private isInHand = false;
  private held: { at: number; seconds: number } | null = null;
  /** Nothing to show until then */
  hasState = false;
  private remote: (LayerDrag & { by: string }) | null = null;
  private isFollowing = false;
  private isOurSpin = false;
  private solvedTime: number | null = null;
  private lastCelebrated = -Infinity;
  /** Turns we've made since it was last solved */
  private ourTurns = 0;
  private drag: Drag | null = null;
  private queue: Move[] = [];
  private orbitVelocity = new Vector2();

  constructor(
    public state: string,
    private camera: Camera,
    private getRect: () => DOMRect,
  ) {
    this.left.view
      .setFromAxisAngle(axisVector(0), START.pitch)
      .multiply(new Quaternion().setFromAxisAngle(axisVector(1), START.yaw));
    this.orientation.copy(this.left.view);
  }

  /** Can't be touched while it's celebrating */
  get isLocked() {
    return !this.hasState || this.solvedTime !== null;
  }

  /** Whether to show the worlds inside, which stay until a layer has been turned */
  get isOpen() {
    return (
      this.hasState &&
      (this.solvedTime === null || this.solvedTime > OPEN_TIME) &&
      isSolved(this.state)
    );
  }

  /** Whether it could be solved before long, so the worlds had better be ready */
  get mightOpen() {
    return this.hasState && (this.ourTurns > 0 || isSolved(this.state));
  }

  get isDragging() {
    return this.drag !== null;
  }

  /** Whether anyone's moving it, here or elsewhere, or only just stopped */
  get isInUse() {
    return this.isMoving || this.restTime < IN_USE_SECONDS;
  }

  private get isMoving() {
    return (
      this.drag !== null ||
      this.isOurSpin ||
      this.remote !== null ||
      this.turning !== null ||
      this.queue.length > 0 ||
      this.solvedTime !== null
    );
  }

  /** Drifts around while it's visible, unless we're using it */
  setVisible(isVisible: boolean, canIdle: boolean) {
    if (isVisible && !this.isVisible) this.isInHand = false;
    this.isVisible = isVisible;
    this.canIdle = canIdle;
    this.onChange?.();
  }

  setHovered(isHovered: boolean) {
    if (isHovered === this.isHovered) return;
    this.isHovered = isHovered;
    this.onChange?.();
  }

  /** Go back to drifting around, once we've finished with it */
  rest() {
    if (this.drag || !this.isVisible) return;
    this.isInHand = false;
    this.onChange?.();
  }

  /** How far the pieces have jumped out of place to celebrate, from 0 to 1 */
  getSpread(): number {
    if (this.solvedTime !== null && !this.turning) {
      const progress = MathUtils.clamp(this.solvedTime / SOLVED_END, 0, 1);
      return Math.sin(progress * Math.PI) ** 2 * SOLVED_SPREAD;
    }
    return 0;
  }

  /** Show this state, unless we're already there */
  setState(state: string) {
    this.hasState = true;
    this.remote = null;
    if (this.getLatestState() !== state) {
      this.drag = null;
      this.settle();
      this.solvedTime = null;
      this.state = state;
    }
    this.onChange?.();
  }

  /** How far a piece has turned from where the state says it is */
  getTurn(position: Vec): { axis: Axis; angle: number } | null {
    if (this.solvedTime !== null && !this.turning) {
      const start = SOLVED_SPIN.delay + (1 - position[1]) * SOLVED_SPIN.stagger;
      const progress = (this.solvedTime - start) / SOLVED_SPIN.seconds;
      return { axis: 1, angle: easeInOut(progress) * Math.PI * 2 };
    }
    const { turning } = this;
    if (!turning) return null;
    return position[turning.axis] === turning.layer ? turning : null;
  }

  /** How far light gets in between this piece and its neighbours, along each axis */
  getOpenness(position: Vec, spread: number): Vec {
    const open: Vec = [spread, spread, spread].map((n) => Math.min(n * 6, 1)) as Vec;
    const { turning } = this;
    if (turning && Math.abs(position[turning.axis] - turning.layer) <= 1) {
      const amount = Math.min(Math.abs(Math.sin(turning.angle * 2)) * 1.6, 1);
      open[turning.axis] = Math.max(open[turning.axis], amount);
    }
    return open;
  }

  /** Play moves made by someone else */
  play(moves: Move[], by?: string) {
    if (moves.length === 0) return;
    const { drag } = this;
    if (drag?.type === "turn" && moves.some(({ axis }) => axis !== drag.axis)) {
      this.drag = null;
      this.onDrag?.(null);
    }
    const isTheirs = by !== undefined && this.remote?.by === by;
    if (isTheirs) this.remote = null;
    const { turning } = this;
    const [move] = moves;
    if (
      isTheirs &&
      moves.length === 1 &&
      this.isFollowing &&
      this.queue.length === 0 &&
      turning?.axis === move.axis &&
      turning.layer === move.layer
    ) {
      this.isFollowing = false;
      this.apply(move);
      turning.angle -= move.turns * QUARTER;
    } else {
      this.queue.push(...moves);
    }
    this.onChange?.();
  }

  get isOrbiting() {
    return this.isOurSpin;
  }

  /** Look at the cube the way someone else just turned it */
  setView(view: View, at = getTime()) {
    this.left = { view: new Quaternion(...view).normalize(), at };
    this.isOffsetStale = true;
    this.orbitVelocity.set(0, 0);
    this.restTime = Math.min(this.restTime, Math.max(getTime() - at, 0) / 1000);
    // Nobody's seen it any other way yet
    if (!this.hasState) this.showLeft(getTime());
    this.onChange?.();
  }

  /** Everyone else follows, and it'll drift from here once it's left alone */
  private shareView(now = getTime()) {
    this.left = { view: this.orientation.clone(), at: now };
    this.isOffsetStale = true;
    this.onView?.(this.orientation.toArray(), now);
  }

  /** Show a layer someone else is holding */
  follow(drag: LayerDrag, by: string) {
    if (this.remote && this.remote.by !== by) return;
    this.remote = { ...drag, by };
    this.onChange?.();
  }

  unfollow(by: string) {
    if (this.remote?.by !== by) return;
    this.remote = null;
    this.onChange?.();
  }

  /** Turns the layer under it, or the whole cube if there isn't one or it shouldn't */
  pointerDown(pointer: Vector2, time: number, canTurnLayer = true) {
    if (this.drag || this.isLocked) return;
    this.orbitVelocity.set(0, 0);
    this.isInHand = true;
    this.shareView();
    const hit = canTurnLayer ? this.pick(pointer) : null;
    if (hit) this.settle();
    this.drag = hit
      ? { type: "pending", start: pointer.clone(), hit }
      : { type: "orbit", last: pointer.clone(), lastTime: time };
    this.isOurSpin = !hit;
    this.onChange?.();
  }

  pointerMove(pointer: Vector2, time: number) {
    if (!this.drag) return;

    if (this.drag.type === "orbit") {
      const delta = pointer.clone().sub(this.drag.last).multiplyScalar(ORBIT_SPEED);
      const seconds = Math.max((time - this.drag.lastTime) / 1000, 0.001);
      this.orbit(delta);
      this.orbitVelocity.lerp(delta.divideScalar(seconds), 0.5);
      this.drag.last.copy(pointer);
      this.drag.lastTime = time;
    } else {
      if (this.drag.type === "pending") {
        if (pointer.distanceTo(this.drag.start) < DEAD_ZONE_PX) return;
        this.settle();
        this.drag = this.chooseLayer(this.drag.start, pointer, this.drag.hit);
      }
      const { start, direction, samples, axis, layer } = this.drag;
      const angle = pointer.clone().sub(start).dot(direction);
      samples.push({ time, angle });
      while (samples.length > 2 && time - samples[0].time > VELOCITY_WINDOW_MS) {
        samples.shift();
      }
      const previous = this.turning?.angle ?? 0;
      const eased = angle - (DETENT * Math.sin(angle * 4)) / 4;
      this.turning = {
        axis,
        layer,
        angle: eased,
        velocity: (eased - previous) * 60,
        stiffness: SPRING.dragged,
      };
      this.onDrag?.({ axis, layer, angle: eased });
    }
    this.onChange?.();
  }

  /** Let go, putting back any layer that was being turned */
  cancelDrag() {
    const { drag } = this;
    this.drag = null;
    if (drag?.type === "turn") this.onDrag?.(null);
    this.onChange?.();
  }

  pointerUp(time: number) {
    const { drag } = this;
    this.drag = null;
    if (drag?.type === "orbit" && time - drag.lastTime > VELOCITY_WINDOW_MS) {
      this.orbitVelocity.set(0, 0);
    }
    if (drag?.type === "turn" && this.turning) {
      const [first, last] = [drag.samples[0], drag.samples[drag.samples.length - 1]];
      const seconds = (last.time - first.time) / 1000;
      const isMoving = time - last.time < VELOCITY_WINDOW_MS && seconds > 0;
      const velocity = isMoving ? (last.angle - first.angle) / seconds : 0;
      const turns = chooseTurns(last.angle, velocity);
      if (turns % 4 === 0) this.onDrag?.(null);
      this.commit({ axis: drag.axis, layer: drag.layer, turns });
      this.turning.angle -= turns * QUARTER;
      this.turning.velocity = MathUtils.clamp(velocity, -25, 25);
    }
    this.onChange?.();
  }

  /** Whether a pointer is over the cube */
  isOver(pointer: Vector2) {
    return this.pick(pointer) !== null;
  }

  /** Advance the animation, returns whether there's more to come */
  step(seconds: number, now = getTime()): boolean {
    this.restTime = this.isMoving ? 0 : this.restTime + seconds;
    const isFree = this.drag?.type !== "turn" && this.solvedTime === null && this.isTogether;
    if (isFree && !this.turning && this.queue.length > 0) this.playNext();

    this.isFollowing = isFree && this.canFollow();
    if (this.isFollowing) this.stepFollowing(seconds);
    else if (this.drag?.type !== "turn") this.stepTurning(seconds);

    if (this.turning) this.leanAxis = this.turning.axis;
    const lean = MathUtils.clamp((this.turning?.velocity ?? 0) * -0.004, -0.05, 0.05);
    this.lean = MathUtils.damp(this.lean, lean, 16, seconds);
    if (this.drag?.type === "turn" && this.turning) this.turning.velocity *= 0.8;
    if (!this.turning && Math.abs(this.lean) < 0.0002) this.lean = 0;

    if (this.drag?.type !== "orbit" && this.orbitVelocity.lengthSq() > 0) {
      this.orbit(this.orbitVelocity.clone().multiplyScalar(seconds));
      this.orbitVelocity.multiplyScalar(Math.exp(-ORBIT_FRICTION * seconds));
      if (this.orbitVelocity.length() < 0.01) this.orbitVelocity.set(0, 0);
    }

    const isHolding = this.drag !== null && now - this.left.at > HOLDING_MS;
    if (this.isOurSpin || isHolding) this.shareView(now);
    if (this.isOurSpin) {
      this.isOurSpin =
        this.drag?.type === "orbit" || this.orbitVelocity.lengthSq() > 0;
    }
    this.stepView(seconds, now);
    this.lift = this.idleLift;
    this.stepSolved(seconds);
    if (this.isLocked !== this.wasLocked) {
      this.wasLocked = this.isLocked;
      this.onLockChange?.();
    }

    return (
      (this.isVisible && this.canIdle && (!this.held || this.held.seconds < 1)) ||
      (this.isVisible && !this.drag && !this.isAtLeft) ||
      this.restTime < IN_USE_SECONDS ||
      this.solvedTime !== null ||
      this.turning !== null ||
      this.lean !== 0 ||
      this.orbitVelocity.lengthSq() > 0 ||
      (this.queue.length > 0 && this.drag?.type !== "turn")
    );
  }

  private getLatestState() {
    return this.queue.reduce(applyMove, this.state);
  }

  private canFollow() {
    const { remote, turning } = this;
    if (!remote || this.queue.length > 0) return false;
    return (
      !turning || (turning.axis === remote.axis && turning.layer === remote.layer)
    );
  }

  private stepFollowing(seconds: number) {
    if (!this.remote) return;
    const { axis, layer, angle } = this.remote;
    const previous = this.turning?.angle ?? 0;
    const next = MathUtils.damp(previous, angle, FOLLOW_SPEED, seconds);
    this.turning = {
      axis,
      layer,
      angle: next,
      velocity: (next - previous) / Math.max(seconds, 0.001),
      stiffness: SPRING.dragged,
    };
  }

  private stepTurning(seconds: number) {
    const { turning } = this;
    if (!turning) return;
    const damping = 2 * DAMPING_RATIO * Math.sqrt(turning.stiffness);
    for (let t = 0; t < seconds; t += STEP_SECONDS) {
      const force =
        -turning.stiffness * turning.angle - damping * turning.velocity;
      turning.velocity += force * STEP_SECONDS;
      turning.angle += turning.velocity * STEP_SECONDS;
    }
    const slack = this.queue.length > 0 ? 20 : 1;
    if (
      Math.abs(turning.angle) < 0.001 * slack &&
      Math.abs(turning.velocity) < 0.05 * slack
    ) {
      this.turning = null;
    }
  }

  /** Where everyone sees it, apart from anyone who's stopped it to use it */
  private getLeft(now: number) {
    const { left, held, canIdle } = this;
    if (!canIdle) return { orientation: left.view.clone(), lift: 0 };
    // Slows to a stop rather than stopping dead
    const slowing = held ? ((1 - Math.exp(-HOLD_SPEED * held.seconds)) / HOLD_SPEED) * 1000 : 0;
    const time = held ? held.at + slowing : now;
    return getDrift(left.view, (time - left.at) / 1000);
  }

  private showLeft(now: number) {
    const { orientation, lift } = this.getLeft(now);
    this.orientation.copy(orientation);
    this.idleLift = lift;
    this.offset.identity();
    this.liftOffset = 0;
    this.isOffsetStale = false;
  }

  private get isAtLeft() {
    return !this.isOffsetStale && this.liftOffset === 0 && this.offset.w === 1;
  }

  private stepView(seconds: number, now: number) {
    const isHeld = this.isHovered || this.isInHand;
    if (isHeld !== (this.held !== null)) {
      this.held = isHeld ? { at: now, seconds: 0 } : null;
      this.isOffsetStale = true;
    } else if (this.held) {
      this.held.seconds += seconds;
    }
    // It goes where we put it
    if (this.drag || this.isOurSpin) return;

    const { orientation, lift } = this.getLeft(now);
    if (this.isOffsetStale) {
      // Carry on from where we're showing it, then ease into place
      this.offset.copy(this.orientation).multiply(orientation.clone().invert());
      if (this.offset.w < 0) this.offset.set(-this.offset.x, -this.offset.y, -this.offset.z, -this.offset.w);
      this.liftOffset = this.idleLift - lift;
      this.isOffsetStale = false;
    }
    // Someone's turning it, so keep up with them
    const isLive = now - this.left.at < HOLDING_MS;
    const speed = isLive ? VIEW_SPEED : CATCH_UP.speed;
    const none = new Quaternion();
    const angle = this.offset.angleTo(none);
    const step = angle * (1 - Math.exp(-speed * seconds));
    this.offset.rotateTowards(none, isLive ? step : Math.min(step, CATCH_UP.max * seconds));
    this.liftOffset = MathUtils.damp(this.liftOffset, 0, speed, seconds);
    if (angle < 0.0005) this.offset.identity();
    if (Math.abs(this.liftOffset) < 0.0002) this.liftOffset = 0;

    this.orientation.multiplyQuaternions(this.offset, orientation).normalize();
    this.idleLift = lift + this.liftOffset;
  }

  private stepSolved(seconds: number) {
    if (this.solvedTime === null) return;
    // Let the last turn click home first
    if (!this.turning) this.solvedTime += seconds;
    if (this.solvedTime >= SOLVED_END) this.solvedTime = null;
    else this.lift += Math.sin((this.solvedTime / SOLVED_END) * Math.PI) ** 2 * SOLVED_SPIN.lift;
  }

  private advance(move: Move) {
    const { axis, layer } = move;
    const turns = ((move.turns % 4) + 4) % 4;
    this.state = applyMove(this.state, move);
    for (const piece of this.pieces) {
      if (piece.position[axis] !== layer) continue;
      piece.position = rotate(piece.position, axis, turns);
      piece.axes = piece.axes.map((v) => rotate(v, axis, turns)) as Piece["axes"];
    }
  }

  private apply(move: Move) {
    this.advance(move);
    if (!isSolved(this.state)) return;
    this.ourTurns = 0;
    const now = performance.now();
    if (now - this.lastCelebrated < CELEBRATE_EVERY_MS) return;
    this.lastCelebrated = now;
    this.solvedTime = 0;
  }

  /** Turn a layer by hand, on top of everything seen so far */
  turnNow(move: Move) {
    this.settle();
    this.commit(move);
  }

  private commit(move: Move) {
    if (move.turns % 4 === 0) return;
    const ourTurns = ++this.ourTurns;
    this.apply(move);
    this.onMove?.(move);
    if (isSolved(this.state) && ourTurns >= MIN_SOLVE_TURNS) this.onSolve?.();
  }

  /** Finish whatever is still snapping into place, so fast solvers never wait */
  private settle() {
    for (const move of this.queue) this.advance(move);
    this.queue = [];
    this.isFollowing = false;
    this.turning = null;
  }

  private playNext() {
    // Skip ahead if there's too much to watch
    if (this.queue.length > MAX_BACKLOG) {
      const skipped = this.queue.splice(0, this.queue.length - 5);
      for (const skip of skipped) this.advance(skip);
    }
    const move = this.queue.shift();
    if (!move) return;
    this.apply(move);
    this.turning = {
      axis: move.axis,
      layer: move.layer,
      angle: -move.turns * QUARTER,
      velocity: 0,
      stiffness: SPRING.remote * (1 + Math.min(this.queue.length, 8)),
    };
  }

  /** Follow the pointer whichever way up the cube is */
  private orbit({ x, y }: Vector2) {
    this.orientation
      .premultiply(new Quaternion().setFromAxisAngle(axisVector(1), x))
      .premultiply(new Quaternion().setFromAxisAngle(axisVector(0), y))
      .normalize();
  }

  private pick(pointer: Vector2): Hit | null {
    const rect = this.getRect();
    const inverse = this.orientation.clone().invert();
    const origin = this.camera.position.clone();
    const direction = new Vector3(
      ((pointer.x - rect.left) / rect.width) * 2 - 1,
      1 - ((pointer.y - rect.top) / rect.height) * 2,
      0.5,
    )
      .unproject(this.camera)
      .sub(origin)
      .applyQuaternion(inverse);
    origin.applyQuaternion(inverse);

    let near = -Infinity;
    let far = Infinity;
    let normal: Vector3 | null = null;
    for (const axis of [0, 1, 2] as const) {
      const d = direction.getComponent(axis) || 1e-9;
      const side = -Math.sign(d);
      const enter = (side * HALF_SIZE - origin.getComponent(axis)) / d;
      const exit = (-side * HALF_SIZE - origin.getComponent(axis)) / d;
      if (enter > near) {
        near = enter;
        normal = axisVector(axis).multiplyScalar(side);
      }
      far = Math.min(far, exit);
    }
    if (!normal || near > far) return null;
    return { point: origin.addScaledVector(direction, near), normal };
  }

  private toScreen(point: Vector3) {
    const rect = this.getRect();
    const { x, y } = point
      .clone()
      .applyQuaternion(this.orientation)
      .project(this.camera);
    return new Vector2(((x + 1) / 2) * rect.width, ((1 - y) / 2) * rect.height);
  }

  /** Of the two ways this face can slide, pick the one the pointer is following */
  private chooseLayer(start: Vector2, pointer: Vector2, { point, normal }: Hit) {
    const moved = pointer.clone().sub(start);
    const origin = this.toScreen(point);
    // Faces seen at a sharp angle would otherwise spin at the slightest touch
    const slowest =
      this.toScreen(new Vector3(0, 0, 0))
        .sub(this.toScreen(new Vector3(0, 1, 0).applyQuaternion(this.orientation.clone().invert())))
        .length() * 0.75;
    const options = ([0, 1, 2] as const)
      .filter((axis) => normal.getComponent(axis) === 0)
      .map((tangentAxis) => {
        const tangent = axisVector(tangentAxis);
        const step = 0.25;
        const pixels = this.toScreen(point.clone().addScaledVector(tangent, step))
          .sub(origin)
          .divideScalar(step);
        const turnAxis = normal.clone().cross(tangent);
        const axis = ([0, 1, 2] as const).find(
          (i) => Math.abs(turnAxis.getComponent(i)) > 0.5,
        )!;
        return {
          axis,
          direction: pixels
            .clone()
            .multiplyScalar(
              turnAxis.getComponent(axis) /
                pixels.length() /
                Math.max(pixels.length(), slowest) /
                HALF_SIZE,
            ),
          match: Math.abs(moved.dot(pixels)) / pixels.length(),
        };
      })
      .sort((a, b) => b.match - a.match);

    const [{ axis, direction }] = options;
    return {
      type: "turn" as const,
      // Starting from here avoids a jump when the dead zone ends
      start: pointer.clone(),
      axis,
      layer: MathUtils.clamp(Math.round(point.getComponent(axis)), -1, 1) as Layer,
      direction,
      samples: [],
    };
  }
}
