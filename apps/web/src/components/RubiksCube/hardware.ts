import { CatmullRomCurve3, Float32BufferAttribute, InstancedBufferAttribute, LatheGeometry, MathUtils, Matrix4, Quaternion, TubeGeometry, Vector2, Vector3 } from "three";

import { CUBIES } from "./cube";

const SCREW = { radius: 0.05, start: 0.4, end: 1.2, pitch: 0.036 };
export const SPRING = { radius: 0.105, wire: 0.0165, start: 0.585, end: 1.14, coils: 9 };

/** Pointing up. The threads are rings, as you can't tell at this size */
export const createScrewGeometry = () => {
  const profile = [new Vector2(0, SCREW.start), new Vector2(SCREW.radius * 0.8, SCREW.start)];
  for (let y = SCREW.start; y < SCREW.end; y += SCREW.pitch) {
    profile.push(new Vector2(SCREW.radius * 0.8, y + SCREW.pitch * 0.15));
    profile.push(new Vector2(SCREW.radius, y + SCREW.pitch * 0.5));
    profile.push(new Vector2(SCREW.radius * 0.8, y + SCREW.pitch * 0.85));
  }
  // Washer, then a domed head
  profile.push(
    new Vector2(0.06, 1.155),
    new Vector2(0.135, 1.155),
    new Vector2(0.14, 1.162),
    new Vector2(0.135, 1.175),
    new Vector2(0.1, 1.176),
    new Vector2(0.104, 1.2),
    new Vector2(0.09, 1.24),
    new Vector2(0.05, 1.262),
    new Vector2(0, 1.266),
  );
  const geometry = new LatheGeometry(profile, 32).toNonIndexed();
  geometry.computeVertexNormals();
  return geometry;
};

/** The first and last coils lie flat, like a real one's, and only those between them stretch */
const FLAT = SPRING.wire * 3;
const STRETCHY = { start: SPRING.start + FLAT, length: SPRING.end - SPRING.start - FLAT * 2 };

const COIL = Array.from({ length: SPRING.coils * 24 + 1 }, (_, i) => {
  const turns = i / 24;
  const first = Math.min(turns, 1) - 1;
  const last = Math.max(turns - SPRING.coils + 1, 0);
  const between = MathUtils.clamp((turns - 1) / (SPRING.coils - 2), 0, 1);
  const angle = turns * Math.PI * 2;
  return new Vector3(
    Math.cos(angle) * SPRING.radius,
    STRETCHY.start + between * STRETCHY.length + (first + last) * SPRING.wire * 2,
    Math.sin(angle) * SPRING.radius,
  );
});

/** `coil` is how much of any stretch each point moves by, from 0 to 1, and how far up its coil is */
export const createSpringGeometry = () => {
  const segments = 360;
  const sides = 12;
  const curve = new CatmullRomCurve3(COIL);
  const geometry = new TubeGeometry(curve, segments, SPRING.wire, sides);
  const { count } = geometry.getAttribute("position");
  const coil = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const { y } = curve.getPointAt(Math.floor(i / (sides + 1)) / segments);
    coil[i * 2] = MathUtils.clamp((y - STRETCHY.start) / STRETCHY.length, 0, 1);
    coil[i * 2 + 1] = y;
  }
  geometry.setAttribute("coil", new Float32BufferAttribute(coil, 2));
  geometry.setAttribute("reach", new InstancedBufferAttribute(new Float32Array(CENTERS.length * 3), 3));
  geometry.setAttribute("lean", new InstancedBufferAttribute(new Float32Array(CENTERS.length * 2), 2));
  return geometry;
};

/**
 * Stretches a spring out to `reach`, arriving at the angle of the screw it's wrapped around.
 * It's straight for as long as the screw is, and only bends in the gap before that.
 */
export const SPRING_BEND = `
  attribute vec2 coil;
  attribute vec3 reach;
  attribute vec2 lean;
  /** Sideways in xy, and how steeply that's changing in zw */
  vec4 getBend() {
    float start = ${STRETCHY.start.toFixed(4)};
    float at = coil.y + (reach.y - ${SPRING.end.toFixed(4)}) * coil.x;
    float screw = max(reach.y - ${(SPRING.end - SCREW.start).toFixed(4)}, start + 0.1);
    if (at >= screw) return vec4(reach.xz + lean * (at - reach.y), lean);
    float gap = screw - start;
    float t = clamp((at - start) / gap, 0.0, 1.0);
    vec2 side = reach.xz + lean * (screw - reach.y);
    return vec4(
      side * t * t * (3.0 - 2.0 * t) + lean * gap * t * t * (t - 1.0),
      side * 6.0 * t * (1.0 - t) / gap + lean * t * (3.0 * t - 2.0)
    );
  }
  vec3 bendSpring(vec3 p) {
    vec4 bend = getBend();
    float stretch = (reach.y - ${SPRING.end.toFixed(4)}) * coil.x;
    return vec3(p.x + bend.x, p.y + stretch - dot(bend.zw, p.xz), p.z + bend.y);
  }
  vec3 bendSpringNormal(vec3 n) {
    vec4 bend = getBend();
    return normalize(vec3(n.x + bend.z * n.y, n.y, n.z + bend.w * n.y));
  }`;

/** A plated disc, facing up and down, with the rounded edges they all have */
export const createMagnetGeometry = (radius: number) => {
  const half = 0.025;
  const bevel = 0.012;
  const steps = 6;
  const corner = Array.from({ length: steps + 1 }, (_, i) => {
    const angle = (i / steps) * (Math.PI / 2);
    return new Vector2(radius - bevel + Math.cos(angle) * bevel, half - bevel + Math.sin(angle) * bevel);
  });
  // Very slightly domed, as the plating is thicker towards the edges
  const inside = radius - bevel;
  const top = [0.8, 0.6, 0.4, 0.2, 0].map((n) => new Vector2(inside * n, half + 0.0035 * (1 - n * n)));
  const upper = [...corner, ...top];
  const lower = upper.map(({ x, y }) => new Vector2(x, -y)).reverse();
  return new LatheGeometry([...lower, ...upper], 48);
};

const UP = new Vector3(0, 1, 0);

/** Which pieces are screwed to the core */
export const CENTERS = CUBIES.map((_, i) => i).filter((i) => CUBIES[i].filter(Boolean).length === 1);

/** From pointing up to where each center belongs, all turned to different angles */
export const SCREW_MATRICES = CENTERS.map((piece, i) =>
  new Matrix4()
    .makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(UP, new Vector3(...CUBIES[piece])))
    .multiply(new Matrix4().makeRotationY(i * 1.9)),
);

/**
 * Runs a spring from the end of a post on the core to the inside of its center.
 * `side` is which way the post points, and `along` is which way the center's screw does.
 */
export const placeSpring = (side: Vector3, end: Vector3, along: Vector3) => {
  const turn = new Quaternion().setFromUnitVectors(UP, side);
  const back = turn.clone().invert();
  const { x, y, z } = along.clone().applyQuaternion(back);
  // Never so far over that it'd fold up
  const up = Math.max(y, 0.3);
  return {
    matrix: new Matrix4().makeRotationFromQuaternion(turn),
    reach: end.clone().applyQuaternion(back),
    lean: new Vector2(x / up, z / up),
  };
};
