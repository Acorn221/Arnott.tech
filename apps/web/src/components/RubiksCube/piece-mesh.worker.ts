import { createCoreMesh, createPieceMesh, PIECES } from "./piece-mesh";

self.onmessage = ({ data: cell }: MessageEvent<number>) => {
  self.postMessage([...PIECES.map((piece) => createPieceMesh(piece, cell)), createCoreMesh(cell)]);
};
