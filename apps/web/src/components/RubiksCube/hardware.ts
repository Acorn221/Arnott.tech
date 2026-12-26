import { CatmullRomCurve3, CylinderGeometry, LatheGeometry, MathUtils, Matrix4, Quaternion, TubeGeometry, Vector2, Vector3 } from "three";

import type { Vec } from "./cube";

const SCREW = { radius: 0.05, start: 0.4, end: 1.2, pitch: 0.036 };
const SPRING = { radius: 0.105, wire: 0.0165, start: 0.6, end: 1.14, coils: 6 };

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

const COIL = Array.from({ length: SPRING.coils * 24 + 1 }, (_, i) => {
  const t = i / (SPRING.coils * 24);
  // Closer together at the ends, where a real one is ground flat
  const height = t - Math.sin(t * Math.PI * 2) * 0.07;
  const angle = t * SPRING.coils * Math.PI * 2;
  return new Vector3(
    Math.cos(angle) * SPRING.radius,
    MathUtils.lerp(SPRING.start + SPRING.wire, SPRING.end - SPRING.wire, height),
    Math.sin(angle) * SPRING.radius,
  );
});

export const createSpringGeometry = () => 
  new TubeGeometry(new CatmullRomCurve3(COIL), 260, SPRING.wire, 8);

export const createMagnetGeometry = (radius: number) => new CylinderGeometry(radius, radius, 0.05, 32);

const SIDES: Vec[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/** One of each for every center, all turned to different angles */
export const SIDE_MATRICES = SIDES.map((side, i) =>
  new Matrix4()
    .makeRotationFromQuaternion(
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...side)),
    )
    .multiply(new Matrix4().makeRotationY(i * 1.9)),
);
