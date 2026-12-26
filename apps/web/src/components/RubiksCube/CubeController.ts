import { type Camera, MathUtils, Quaternion, Vector2, Vector3 } from "three";

import {
  applyMove,
  type Axis,
  CUBIES,
  isSolved,
  type Layer,
  type Move,
  rotate,
  type Vec,
} from "./cube";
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
const DAMPING_RATIO = 0.74;
const STEP_SECONDS = 1 / 240;
const IDLE = { spin: 0.32, sway: 0.16, swaySpeed: 0.55, bob: 0.05, bobSpeed: 1.3 };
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

/** Centers go on first, then edges, then corners, each pulled in by magnets */
const ASSEMBLY = {
  hold: 0.5,
  stagger: 0.42,
  jitter: 0.3,
  seconds: 0.75,
  shrink: 0.6,
};
const ASSEMBLY_END =
  ASSEMBLY.hold + ASSEMBLY.stagger * 2 + ASSEMBLY.jitter + ASSEMBLY.seconds;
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
const OPEN_TIME = { solved: SOLVED_END * 0.5, assembly: ASSEMBLY_END * 0.45 };

/** Fewer than any real solve, but enough to rule out undoing a turn or stealing the last one */
export const MIN_SOLVE_TURNS = 15;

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
  /** Called as we turn the whole cube around */
  onView: ((view: View) => void) | null = null;
  onChange: (() => void) | null = null;
  onLockChange: (() => void) | null = null;
  /** Called when we solve it ourselves, not when someone else does */
  onSolve: (() => void) | null = null;

  /** Height of the whole cube above its resting place */
  lift = 0;
  /** Shrinks to stay in view while the pieces are apart */
  scale = 1;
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
  private isHovered = false;
  private wasLocked = false;

  private isVisible = false;
  private isIdle = false;
  private idleStrength = 0;
  private idleTime = 0;
  /** Nothing to show until then */
  hasState = false;
  private remote: (LayerDrag & { by: string }) | null = null;
  private isFollowing = false;
  private isOurSpin = false;
  private targetView: Quaternion | null = null;
  private solvedTime: number | null = null;
  private lastCelebrated = -Infinity;
  /** Turns we've made since it was last solved */
  private ourTurns = 0;
  private assemblyTime: number | null = null;
  private drag: Drag | null = null;
  private queue: Move[] = [];
  private orbitVelocity = new Vector2();

  constructor(
    public state: string,
    private camera: Camera,
    private getRect: () => DOMRect,
  ) {
    this.orientation
      .setFromAxisAngle(axisVector(0), START.pitch)
      .multiply(new Quaternion().setFromAxisAngle(axisVector(1), START.yaw));
  }

  /** Can't be touched while it's coming together or celebrating */
  get isLocked() {
    return (
      this.assemblyTime !== null ||
      !this.hasState ||
      this.solvedTime !== null
    );
  }

  /** Whether to show the worlds inside, which stay until a layer has been turned */
  get isOpen() {
    return (
      this.hasState &&
      (this.assemblyTime === null || this.assemblyTime > OPEN_TIME.assembly) &&
      (this.solvedTime === null || this.solvedTime > OPEN_TIME.solved) &&
      isSolved(this.state)
    );
  }

  get isDragging() {
    return this.drag !== null;
  }

  spin(x: number, y: number) {
    this.orbitVelocity.set(x, y);
    this.onChange?.();
  }

  /** Drift around while nobody has touched it since it came into view */
  setVisible(isVisible: boolean, canIdle: boolean) {
    if (isVisible && !this.isVisible && canIdle) this.isIdle = true;
    this.isVisible = isVisible;
    this.onChange?.();
  }

  setHovered(isHovered: boolean) {
    if (isHovered === this.isHovered) return;
    this.isHovered = isHovered;
    this.onChange?.();
  }

  /** Start in pieces, which come together once it's in view */
  takeApart() {
    if (this.drag) return;
    this.settle();
    this.solvedTime = null;
    this.assemblyTime = 0;
    this.scale = 1 / (1 + ASSEMBLY.shrink);
    this.onChange?.();
  }

  /** How far out of place a piece is, from 0 when it's home to 1 */
  getSpread(position: Vec): number {
    if (this.assemblyTime !== null) {
      const order = position.filter(Boolean).length - 1;
      const [x, y, z] = position;
      const jitter = (((x * 7 + y * 3 + z * 5 + 15) * 11) % 13) / 13;
      const start =
        ASSEMBLY.hold + order * ASSEMBLY.stagger + jitter * ASSEMBLY.jitter;
      const progress = (this.assemblyTime - start) / ASSEMBLY.seconds;
      return 1 - MathUtils.clamp(progress, 0, 1) ** 3;
    }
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
  getOpenness(position: Vec): Vec {
    const spread = this.getSpread(position);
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
    if (this.assemblyTime !== null) {
      for (const move of moves) this.advance(move);
      this.onChange?.();
      return;
    }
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
  setView(view: View) {
    this.targetView = new Quaternion(...view).normalize();
    this.isIdle = false;
    this.orbitVelocity.set(0, 0);
    this.onChange?.();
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
    this.isIdle = false;
    this.targetView = null;
    this.onView?.(this.orientation.toArray());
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
  step(seconds: number): boolean {
    const isFree =
      this.drag?.type !== "turn" &&
      this.solvedTime === null &&
      this.assemblyTime === null;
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

    if (this.isOurSpin) {
      this.onView?.(this.orientation.toArray());
      this.isOurSpin =
        this.drag?.type === "orbit" || this.orbitVelocity.lengthSq() > 0;
    }
    this.stepView(seconds);
    this.stepIdle(seconds);
    this.stepSolved(seconds);
    this.stepAssembly(seconds);
    if (this.isLocked !== this.wasLocked) {
      this.wasLocked = this.isLocked;
      this.onLockChange?.();
    }

    return (
      (this.isVisible && this.isIdle && !this.isHovered) ||
      this.idleStrength > 0 ||
      this.solvedTime !== null ||
      (this.isVisible && this.hasState && this.assemblyTime !== null) ||
      (this.scale !== 1 && this.assemblyTime === null) ||
      (this.targetView !== null && !this.drag) ||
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

  private stepView(seconds: number) {
    if (!this.targetView || this.drag) return;
    this.orientation.slerp(this.targetView, 1 - Math.exp(-VIEW_SPEED * seconds));
    if (this.orientation.angleTo(this.targetView) < 0.0005) this.targetView = null;
  }

  private stepIdle(seconds: number) {
    const isActive = this.isVisible && this.isIdle && !this.isHovered;
    this.idleStrength = MathUtils.damp(
      this.idleStrength,
      isActive ? 1 : 0,
      isActive ? 1.5 : 6,
      seconds,
    );
    if (!isActive && this.idleStrength < 0.002) this.idleStrength = 0;
    this.idleTime += seconds * this.idleStrength;
    const sway = IDLE.sway * IDLE.swaySpeed * Math.cos(this.idleTime * IDLE.swaySpeed);
    if (this.idleStrength > 0 && this.drag?.type !== "orbit") {
      this.orbit(
        new Vector2(IDLE.spin, sway).multiplyScalar(seconds * this.idleStrength),
      );
    }
    this.lift = Math.sin(this.idleTime * IDLE.bobSpeed) * IDLE.bob * this.idleStrength;
  }

  private stepAssembly(seconds: number) {
    if (this.assemblyTime !== null && this.isVisible && this.hasState) {
      this.assemblyTime += seconds;
      if (this.assemblyTime >= ASSEMBLY_END) this.assemblyTime = null;
    }
    const spread = this.getSpread([1, 1, 1]);
    const target = 1 / (1 + ASSEMBLY.shrink * spread);
    this.scale = MathUtils.damp(this.scale, target, 9, seconds);
    if (spread === 0 && Math.abs(this.scale - 1) < 0.0005) this.scale = 1;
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

  /** Follow the pointer whichever way up the cube is, but drift around its own middle */
  private orbit({ x, y }: Vector2) {
    const up = this.isIdle ? this.getUpright() : axisVector(1);
    this.orientation
      .premultiply(new Quaternion().setFromAxisAngle(up, x))
      .premultiply(new Quaternion().setFromAxisAngle(axisVector(0), y))
      .normalize();
  }

  /** Where the cube's most vertical axis points */
  private getUpright() {
    const [up] = ([0, 1, 2] as const)
      .map((axis) => axisVector(axis).applyQuaternion(this.orientation))
      .sort((a, b) => Math.abs(b.y) - Math.abs(a.y));
    return up.y < 0 ? up.negate() : up;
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
