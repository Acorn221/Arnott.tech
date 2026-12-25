import { BufferGeometry, Float32BufferAttribute } from "three";

export const TILE_HALF = 0.418;
export const TILE_CORNER = 0.105;
const TILE_HEIGHT = 0.011;
const TILE_BEVEL = 0.007;
const TILE_DOME = 0.0015;
const CORNER_SEGMENTS = 12;
const EDGE_SEGMENTS = 10;
const TOP_RINGS = 12;
const BEVEL_SEGMENTS = 8;

/** Points and outward normals around a rounded square */
const createOutline = () => {
  const straight = TILE_HALF - TILE_CORNER;
  return [0, 1, 2, 3].flatMap((side) => {
    const angle = side * (Math.PI / 2);
    const turn = (x: number, y: number) => ({
      x: x * Math.cos(angle) - y * Math.sin(angle),
      y: x * Math.sin(angle) + y * Math.cos(angle),
    });
    const edge = Array.from({ length: EDGE_SEGMENTS }, (_, i) => ({
      point: turn(TILE_HALF, straight * ((2 * i) / EDGE_SEGMENTS - 1)),
      normal: turn(1, 0),
    }));
    const corner = Array.from({ length: CORNER_SEGMENTS }, (_, i) => {
      const a = (i / CORNER_SEGMENTS) * (Math.PI / 2);
      return {
        point: turn(
          straight + Math.cos(a) * TILE_CORNER,
          straight + Math.sin(a) * TILE_CORNER,
        ),
        normal: turn(Math.cos(a), Math.sin(a)),
      };
    });
    return [...edge, ...corner];
  });
};

/** A thin vinyl sticker, very slightly domed so highlights roll across it */
export const createTileGeometry = () => {
  const outline = createOutline();
  const positions: number[] = [];
  const normals: number[] = [];

  const addTop = (x: number, y: number) => {
    const [u, v] = [x / TILE_HALF, y / TILE_HALF];
    positions.push(x, y, TILE_HEIGHT + TILE_DOME * (1 - u * u) * (1 - v * v));
    const slope = (2 * TILE_DOME) / TILE_HALF;
    const normal = [slope * u * (1 - v * v), slope * v * (1 - u * u), 1];
    const length = Math.hypot(...normal);
    normals.push(...normal.map((n) => n / length));
  };

  const inset = 1 - TILE_BEVEL / TILE_HALF;
  addTop(0, 0);
  for (let ring = 1; ring <= TOP_RINGS; ring++) {
    const scale = inset * (ring / TOP_RINGS);
    for (const { point } of outline) addTop(point.x * scale, point.y * scale);
  }

  const topEdge = positions.slice(-outline.length * 3);
  for (let i = 1; i <= BEVEL_SEGMENTS + 1; i++) {
    const angle = Math.min(i / BEVEL_SEGMENTS, 1) * (Math.PI / 2);
    const isSkirt = i > BEVEL_SEGMENTS;
    const scale = inset + (1 - inset) * Math.sin(angle);
    for (const [j, { point, normal }] of outline.entries()) {
      const z = topEdge[j * 3 + 2] - TILE_BEVEL * (1 - Math.cos(angle));
      positions.push(point.x * scale, point.y * scale, isSkirt ? -0.02 : z);
      normals.push(
        normal.x * Math.sin(angle),
        normal.y * Math.sin(angle),
        Math.cos(angle),
      );
    }
  }

  const count = outline.length;
  const ringCount = TOP_RINGS + BEVEL_SEGMENTS + 1;
  const indices: number[] = [];
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    indices.push(0, 1 + i, 1 + next);
    for (let ring = 0; ring < ringCount - 1; ring++) {
      const inner = 1 + ring * count;
      const outer = inner + count;
      indices.push(inner + i, outer + i, outer + next);
      indices.push(inner + i, outer + next, inner + next);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
};
