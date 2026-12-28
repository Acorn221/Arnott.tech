import { PerspectiveCamera, Quaternion, Vector2 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SOLVED } from "../cube";
import { CubeController } from "../CubeController";
import { getDrift, IN_USE_SECONDS } from "../drift";
import type { View } from "../messages";
import { PiecePose } from "../piece-pose";

const VIEW: View = [0.5, 0.5, 0.5, 0.5];

describe("drifting", () => {
  beforeEach(() => void vi.useFakeTimers({ now: 1.8e12 }));
  afterEach(() => void vi.useRealTimers());

  const create = () => {
    const camera = new PerspectiveCamera(25, 1);
    camera.position.set(0, 0, 13);
    camera.updateMatrixWorld();
    const cube = new CubeController(SOLVED, camera, () => new DOMRect(0, 0, 400, 400));
    cube.setVisible(true, true);
    return cube;
  };
  const run = (cubes: CubeController[], seconds: number, fps = 60) => {
    for (let i = 0; i < seconds * fps; i++) {
      vi.advanceTimersByTime(1000 / fps);
      for (const cube of cubes) cube.step(1 / fps);
    }
  };
  const expectSame = (a: CubeController, b: CubeController) => {
    expect(a.orientation.angleTo(b.orientation)).toBeLessThan(0.001);
    expect(a.lift).toBeCloseTo(b.lift, 3);
  };

  it("looks the same to people who turn up at different times", () => {
    const early = create();
    early.setState(SOLVED);
    run([early], 7.3);
    const late = create();
    late.setState(SOLVED);
    run([early, late], 0.1);
    expectSame(early, late);
    run([early, late], 5);
    expectSame(early, late);
  });

  it("is where it was left for anyone who turns up later, however slow their frames", () => {
    const early = create();
    early.setState(SOLVED);
    early.setView(VIEW);
    const at = Date.now();
    run([early], 2);
    expect(early.orientation.angleTo(new Quaternion(...VIEW))).toBeLessThan(0.001);
    run([early], 20, 13);
    expect(early.orientation.angleTo(new Quaternion(...VIEW))).toBeGreaterThan(0.1);
    const late = create();
    late.setView(VIEW, at);
    late.setState(SOLVED);
    run([early, late], 0.1);
    expectSame(early, late);
  });

  it("stops under the mouse, then catches up without jumping", () => {
    const [cube, other] = [create(), create()];
    for (const each of [cube, other]) each.setState(SOLVED);
    run([cube, other], 1);
    cube.setHovered(true);
    run([cube, other], 1);
    const stopped = cube.orientation.clone();
    run([cube, other], 5);
    expect(cube.orientation.angleTo(stopped)).toBeLessThan(0.001);
    cube.setHovered(false);
    let last = cube.orientation.clone();
    for (let i = 0; i < 300; i++) {
      run([cube, other], 1 / 60);
      expect(cube.orientation.angleTo(last)).toBeLessThan(0.05);
      last = cube.orientation.clone();
    }
    expectSame(cube, other);
  });

  it("waits while someone keeps hold of a layer, then goes on together", () => {
    const [cube, other] = [create(), create()];
    for (const each of [cube, other]) each.setState(SOLVED);
    cube.onView = (view, at) => other.setView(view, at);
    run([cube, other], 1);
    cube.pointerDown(new Vector2(200, 200), 0);
    cube.pointerMove(new Vector2(240, 200), 100);
    run([cube, other], 1);
    const held = other.orientation.clone();
    run([cube, other], 15);
    expect(cube.isDragging).toBe(true);
    expect(other.orientation.angleTo(held)).toBeLessThan(0.001);
    cube.cancelDrag();
    cube.rest();
    run([cube, other], 12);
    expect(other.orientation.angleTo(held)).toBeGreaterThan(0.1);
    expectSame(cube, other);
  });

  it("starts gently", () => {
    const view = new Quaternion(...VIEW);
    let last = view;
    for (let t = IN_USE_SECONDS; t < IN_USE_SECONDS + 0.1; t += 1 / 60) {
      const { orientation } = getDrift(view, t);
      expect(orientation.angleTo(last)).toBeLessThan(0.001);
      last = orientation;
    }
  });

  it("has every floating piece in the same place for everyone", () => {
    const cube = create();
    cube.setState(SOLVED);
    const poses = [new PiecePose(), new PiecePose()];
    const step = (pose: PiecePose) => pose.step(cube, cube.orientation, 0, false, 1 / 60);
    for (let i = 0; i < 500; i++) {
      vi.advanceTimersByTime(1000 / 60);
      step(poses[0]);
    }
    for (let i = 0; i < 200; i++) {
      vi.advanceTimersByTime(1000 / 60);
      poses.forEach(step);
    }
    for (const i of cube.pieces.keys()) {
      const [a, b] = poses.map((pose) => pose.getMatrix(i)!.elements);
      a.forEach((n, j) => expect(n).toBeCloseTo(b[j], 6));
    }
  });
});
