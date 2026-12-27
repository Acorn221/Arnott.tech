import preview from "./cube-preview.bin";

/** The same letters, in the same order, as in apps/web/scripts/link-preview */
const COLORS = "ROWYGB";
const STATE = /^[ROWYGB]{54}$/;

export const isCubeState = (value: unknown): value is string =>
  typeof value === "string" && STATE.test(value);

/** Pieces of the picture in order, stored once for each way its stickers could be colored */
type Run = [stickers: number[], lengths: number[]];

const parse = () => {
  const indexLength = new DataView(preview).getUint32(0, true);
  const index = new Uint8Array(preview, 4, indexLength);
  let offset = 4 + indexLength;
  return (JSON.parse(new TextDecoder().decode(index)) as Run[]).map(([stickers, lengths]) => ({
    stickers,
    options: lengths.map((length) => {
      const bytes = new Uint8Array(preview, offset, length);
      offset += length;
      return bytes;
    }),
  }));
};

let runs: ReturnType<typeof parse> | undefined;

/** Joins up the parts of a JPEG that match this cube, as drawing one here would take too long */
export const createCubePreview = (state: string) => {
  runs ??= parse();
  const parts = runs.map(({ stickers, options }) => {
    const option = stickers.reduce((sum, sticker) => sum * 6 + COLORS.indexOf(state[sticker]), 0);
    return options[option];
  });
  const picture = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let offset = 0;
  for (const part of parts) {
    picture.set(part, offset);
    offset += part.length;
  }
  return picture;
};
