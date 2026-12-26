import type { Vec } from "./cube";

const OUTER = 1.4925;
const GAP = 0.011;
const FILLET = 0.082;
const CORE_RADIUS = 0.64;
/** The three kinds of piece in a cube: centers, edges and corners */
export const PIECES: Vec[] = [
  [1, 0, 0],
  [1, 1, 0],
  [1, 1, 1],
];
/** Hole up the middle of each center, for the screw and spring that hold it on */
const BORE = { radius: 0.165, end: 1.3 };
export const MAGNET = { offset: 1.29, radius: 0.085, recess: 0.05 };

const length2 = (a: number, b: number) => Math.sqrt(a * a + b * b);
const length3 = (a: number, b: number, c: number) =>
  Math.sqrt(a * a + b * b + c * c);

/** Join two shapes with a rounded crease, like moulded plastic */
const fuse = (a: number, b: number, softness: number) => {
  const blend = Math.max(softness - Math.abs(a - b), 0) / softness;
  return Math.min(a, b) - (blend * blend * softness) / 4;
};

/** Cut a hole, leaving a slightly rounded edge */
const carve = (solid: number, hole: number) => {
  const blend = Math.max(0.03 - Math.abs(solid + hole), 0) / 0.03;
  return Math.max(solid, -hole) + blend * blend * 0.0075;
};

const smoothstep = (from: number, to: number, x: number) => {
  const t = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
};
const ridge = (from: number, to: number, soft: number, x: number) =>
  smoothstep(from, from + soft, x) * (1 - smoothstep(to - soft, to, x));

/**
 * Height of the seam between two layers, by distance from the axis they turn
 * around. It's the same all the way round, so the tongues and grooves
 * interlock but can never collide mid-turn.
 */
const seam = (radius: number) =>
  0.5 -
  0.11 * ridge(0.72, 1.27, 0.12, radius) -
  0.08 * ridge(0.72, 1.47, 0.11, radius);

/** Signed distance to a piece, in the coordinates of the whole cube */
export const createDistance = (piece: Vec) => {
  const isCenter = piece.filter(Boolean).length === 1;
  const magnetAxes = piece.every((n) => n === 1) ? [0, 1, 2] : piece[1] === 1 ? [2] : [];

  return (p: Vec) => {
    let outside = 0;
    let inside = -Infinity;
    for (let axis = 0; axis < 3; axis++) {
      const radius = length2(p[(axis + 1) % 3], p[(axis + 2) % 3]);
      const height = seam(radius);
      const slope = (seam(radius + 0.002) - height) / 0.002;
      const along = piece[axis] === 0 ? Math.abs(p[axis]) : p[axis];
      const toSeam = (along - height) / Math.sqrt(1 + slope * slope);
      const side =
        piece[axis] === 0
          ? toSeam + GAP
          : Math.max(GAP - toSeam, p[axis] - OUTER);
      outside += Math.max(side + FILLET, 0) ** 2;
      inside = Math.max(inside, side + FILLET);
    }
    let distance = Math.sqrt(outside) + Math.min(inside, 0) - FILLET;
    distance = Math.max(distance, CORE_RADIUS - length3(p[0], p[1], p[2]));

    if (distance > 0.1) return distance;
    if (isCenter) {
      const hole = Math.max(length2(p[1], p[2]) - BORE.radius, p[0] - BORE.end);
      distance = carve(distance, hole);
    }
    for (const axis of magnetAxes) {
      const radius = length2(
        p[(axis + 1) % 3] - MAGNET.offset,
        p[(axis + 2) % 3] - MAGNET.offset,
      );
      const along = piece[axis] === 0 ? Math.abs(p[axis]) : p[axis];
      const hole = Math.max(radius - MAGNET.radius - 0.012, Math.abs(along - 0.5) - 0.09);
      const [u, v] = [p[(axis + 1) % 3], p[(axis + 2) % 3]];
      const track = Math.max(
        Math.abs(length2(u, v) - 1.585) - 0.06,
        Math.max(u, v) - 1.36,
        Math.abs(along - 0.5) - 0.06,
      );
      distance = carve(carve(distance, hole), track);
    }
    return distance;
  };
};

const CORE = { ball: 0.34, post: 0.19, collar: 0.255, length: 0.6 };

/** Signed distance to the part in the middle that all six centers are screwed to */
export const getCoreDistance = (p: Vec) => {
  let distance = length3(p[0], p[1], p[2]) - CORE.ball;
  let hole = Infinity;
  for (let axis = 0; axis < 3; axis++) {
    const radius = length2(p[(axis + 1) % 3], p[(axis + 2) % 3]);
    const along = Math.abs(p[axis]);
    const post = Math.max(radius - CORE.post, along - CORE.length + 0.02);
    const collar = Math.max(radius - CORE.collar, Math.abs(along - 0.4) - 0.022);
    distance = fuse(distance, fuse(post - 0.012, collar - 0.012, 0.03), 0.07);
    hole = Math.min(hole, Math.max(radius - 0.085, 0.45 - along));
  }
  // Hollowed out between the posts, so it cools evenly in the mould
  const [x, y, z] = p.map((n) => Math.abs(n) - 0.235);
  hole = Math.min(hole, length3(x, y, z) - 0.1);
  return carve(distance, hole);
};

export const createCoreMesh = (cell: number) =>
  createMesh(getCoreDistance, [-0.66, -0.66, -0.66], [0.66, 0.66, 0.66], cell);

export interface PieceMesh {
  positions: Float32Array;
  normals: Float32Array;
  /** How open to the light, and how sharp an edge, each vertex is */
  surface: Float32Array;
  triangles: Uint32Array;
}

export const createPieceMesh = (piece: Vec, cell: number) =>
  createMesh(
    createDistance(piece),
    piece.map((n) => (n === 0 ? -0.55 : 0.28)),
    piece.map((n) => (n === 0 ? 0.55 : 1.54)),
    cell,
  );

/** Blur values between neighbouring vertices, as sharp creases leave them jagged */
const soften = (values: number[], triangles: number[], width: number, passes: number) => {
  let current = values;
  for (let pass = 0; pass < passes; pass++) {
    const sums = [...current];
    const counts = new Array<number>(values.length / width).fill(1);
    for (let i = 0; i < triangles.length; i++) {
      const from = triangles[i];
      const to = triangles[i % 3 === 2 ? i - 2 : i + 1];
      for (let k = 0; k < width; k++) sums[to * width + k] += current[from * width + k];
      counts[to]++;
    }
    current = sums.map((sum, i) => sum / counts[Math.floor(i / width)]);
  }
  return current;
};

/** Turn a distance function into a smooth mesh, using surface nets */
export const createMesh = (
  distance: (p: Vec) => number,
  min: number[],
  max: number[],
  cell: number,
): PieceMesh => {
  const size = max.map((n, i) => Math.ceil((n - min[i]) / cell) + 1);
  const [sx, sy, sz] = size;
  const index = (x: number, y: number, z: number) => (x * sy + y) * sz + z;
  const field = new Float32Array(sx * sy * sz);

  for (let x = 0; x < sx; x++) {
    for (let y = 0; y < sy; y++) {
      for (let z = 0; z < sz; z++) {
        const d = distance([min[0] + x * cell, min[1] + y * cell, min[2] + z * cell]);
        // Nothing can cross zero closer than the distance, so skip ahead
        const skip = Math.min(Math.floor(Math.abs(d) / cell / 1.6), sz - 1 - z);
        field.fill(d, index(x, y, z), index(x, y, z) + Math.max(skip, 0) + 1);
        z += Math.max(skip, 0);
      }
    }
  }

  const gradient = ([px, py, pz]: Vec): Vec => {
    const e = 0.004;
    const x = distance([px + e, py, pz]) - distance([px - e, py, pz]);
    const y = distance([px, py + e, pz]) - distance([px, py - e, pz]);
    const z = distance([px, py, pz + e]) - distance([px, py, pz - e]);
    const length = length3(x, y, z) || 1;
    return [x / length, y / length, z / length];
  };

  const positions: number[] = [];
  const normals: number[] = [];
  const surface: number[] = [];
  const vertices = new Int32Array(field.length).fill(-1);

  for (let x = 0; x < sx - 1; x++) {
    for (let y = 0; y < sy - 1; y++) {
      for (let z = 0; z < sz - 1; z++) {
        const sum = [0, 0, 0];
        let crossings = 0;
        for (let axis = 0; axis < 3; axis++) {
          for (let i = 0; i < 4; i++) {
            const a = [0, 0, 0];
            a[(axis + 1) % 3] = i & 1;
            a[(axis + 2) % 3] = i >> 1;
            const b = [...a];
            b[axis] = 1;
            const da = field[index(x + a[0], y + a[1], z + a[2])];
            const db = field[index(x + b[0], y + b[1], z + b[2])];
            if (da < 0 === db < 0) continue;
            a[axis] = da / (da - db);
            for (let k = 0; k < 3; k++) sum[k] += a[k];
            crossings++;
          }
        }
        if (crossings === 0) continue;

        const at = [x, y, z].map(
          (n, k) => min[k] + (n + sum[k] / crossings) * cell,
        ) as Vec;
        let normal = gradient(at);
        const correction = Math.min(Math.max(distance(at), -cell), cell) * 0.9;
        const p = at.map((n, k) => n - normal[k] * correction) as Vec;
        normal = gradient(p);

        const probe = (reach: number) =>
          distance(p.map((n, k) => n + normal[k] * reach) as Vec);
        const openness = Math.min(Math.max(probe(0.09) / 0.09, 0), 1);
        const sharpness = Math.min(Math.max(1 + probe(-0.06) / 0.06, 0), 1);

        vertices[index(x, y, z)] = positions.length / 3;
        positions.push(...p);
        normals.push(...normal);
        surface.push(openness, sharpness);
      }
    }
  }

  const triangles: number[] = [];
  for (let x = 1; x < sx - 1; x++) {
    for (let y = 1; y < sy - 1; y++) {
      for (let z = 1; z < sz - 1; z++) {
        const isInside = field[index(x, y, z)] < 0;
        for (let axis = 0; axis < 3; axis++) {
          const step = [0, 0, 0];
          step[axis] = 1;
          if (field[index(x + step[0], y + step[1], z + step[2])] < 0 === isInside) continue;
          const corner = (u: number, v: number) => {
            const c = [x, y, z];
            c[(axis + 1) % 3] -= u;
            c[(axis + 2) % 3] -= v;
            return vertices[index(c[0], c[1], c[2])];
          };
          const [a, b, c, d] = [corner(1, 1), corner(0, 1), corner(0, 0), corner(1, 0)];
          triangles.push(...(isInside ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
        }
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    surface: new Float32Array(soften(surface, triangles, 2, 3)),
    triangles: new Uint32Array(triangles),
  };
};
