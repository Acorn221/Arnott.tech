import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from "three";

import { CUBIES, type Vec } from "./cube";
import { MAGNET, type PieceMesh, PIECES } from "./piece-mesh";

interface CubeGeometries {
  /** In the order of PIECES */
  pieces: BufferGeometry[];
  core: BufferGeometry;
}

/** Shaping these is slow enough to stutter, so it happens in a worker */
export const cubeGeometries = new Promise<CubeGeometries>((resolve, reject) => {
  const worker = new Worker(new URL("./piece-mesh.worker.ts", import.meta.url), {
    type: "module",
  });
  const isPhone = window.matchMedia("(pointer: coarse)").matches;
  worker.postMessage(isPhone ? 0.031 : 0.019);
  worker.onerror = () => {
    reject(new Error("Failed to shape the cube's pieces"));
    worker.terminate();
  };
  worker.onmessage = ({ data }: MessageEvent<PieceMesh[]>) => {
    const geometries = data.map(({ positions, normals, surface, triangles }) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(positions, 3));
      geometry.setAttribute("normal", new BufferAttribute(normals, 3));
      geometry.setAttribute("surface", new BufferAttribute(surface, 2));
      geometry.setIndex(new BufferAttribute(triangles, 1));
      return geometry;
    });
    resolve({ pieces: geometries.slice(0, PIECES.length), core: geometries[PIECES.length] });
    worker.terminate();
  };
});

const ROTATIONS = [0, 1, 2, 3].flatMap((x) =>
  [0, 1, 2, 3].flatMap((y) =>
    [0, 1, 2, 3].map((z) =>
      new Matrix4()
        .makeRotationX((x * Math.PI) / 2)
        .multiply(new Matrix4().makeRotationY((y * Math.PI) / 2))
        .multiply(new Matrix4().makeRotationZ((z * Math.PI) / 2)),
    ),
  ),
);

export interface Part {
  position: Vec;
  matrix: Matrix4;
}

/** Where each kind of piece goes */
export const PIECE_PARTS = PIECES.map((piece) => {
  const kind = piece.filter(Boolean).length;
  return CUBIES.filter((c) => c.filter(Boolean).length === kind).map(
    (position): Part => ({
      position,
      matrix: ROTATIONS.find(
        (rotation) =>
          new Vector3(...piece)
            .applyMatrix4(rotation)
            .distanceTo(new Vector3(...position)) < 0.01,
      )!,
    }),
  );
});

/** Real speedcubes have magnets in the faces where pieces meet */
export const MAGNETS: Part[] = CUBIES.flatMap((position) =>
  ([0, 1, 2] as const).flatMap((axis) => {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    if (position[u] === 0 || position[v] === 0) return [];
    const sides = position[axis] === 0 ? [-1, 1] : [position[axis]];
    return sides.map((side) => {
      const depth = position[axis] === 0 ? -1 : 1;
      const at = new Vector3();
      at.setComponent(axis, side * (0.5 + depth * (MAGNET.recess + 0.03)));
      at.setComponent(u, position[u] * MAGNET.offset);
      at.setComponent(v, position[v] * MAGNET.offset);
      const matrix = new Matrix4();
      if (axis === 0) matrix.makeRotationZ(Math.PI / 2);
      if (axis === 2) matrix.makeRotationX(Math.PI / 2);
      return { position, matrix: matrix.setPosition(at) };
    });
  }),
);
