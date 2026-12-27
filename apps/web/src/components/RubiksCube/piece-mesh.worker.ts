import { createCoreMesh, createPieceMesh, PIECES } from "./piece-mesh";

export interface MeshRequest {
  /** Which of PIECES, or the core if it's none of them */
  shape: number;
  cells: number[];
}

self.onmessage = ({ data: { shape, cells } }: MessageEvent<MeshRequest>) => {
  const piece = PIECES.at(shape);
  self.postMessage(cells.map((cell) => (piece ? createPieceMesh(piece, cell) : createCoreMesh(cell))));
};
