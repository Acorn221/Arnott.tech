import { CatmullRomCurve3, Float32BufferAttribute, LatheGeometry, MathUtils, Matrix4, Quaternion, TubeGeometry, Vector2, Vector3 } from "three";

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

/** Morphs to one unit longer, which opens up the coils without thickening the wire */
export const createSpringGeometry = () => {
  const segments = 360;
  const sides = 12;
  const curve = new CatmullRomCurve3(COIL);
  const geometry = new TubeGeometry(curve, segments, SPRING.wire, sides);
  const { count } = geometry.getAttribute("position");
  const longer = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const { y } = curve.getPointAt(Math.floor(i / (sides + 1)) / segments);
    longer[i * 3 + 1] = MathUtils.clamp((y - STRETCHY.start) / STRETCHY.length, 0, 1);
  }
  geometry.morphAttributes.position = [new Float32BufferAttribute(longer, 3)];
  geometry.morphTargetsRelative = true;
  return geometry;
};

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
 * `side` is which way the post points.
 */
export const placeSpring = (side: Vector3, end: Vector3) => {
  const start = side.clone().multiplyScalar(SPRING.start);
  const along = end.clone().sub(start);
  const stretch = along.length() - (SPRING.end - SPRING.start);
  const turn = new Quaternion().setFromUnitVectors(UP, along.normalize());
  const origin = start.addScaledVector(along, -SPRING.start);
  return { matrix: new Matrix4().compose(origin, turn, new Vector3(1, 1, 1)), stretch };
};
