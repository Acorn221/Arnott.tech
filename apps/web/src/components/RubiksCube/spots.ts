import type { Mode, Spot } from "./piece-pose";

/** How close counts as reaching for it, in pieces from the middle */
export const REACH = 3;

/** How far across it is in pieces, while it's apart and together */
const ACROSS = 6.4;
const ACROSS_WHOLE = 5;
/** Any shorter, like a phone on its side, and it has to be kept below the header */
const SHORT = 700;
const HEADER_HEIGHT = 64;
/** Where the words end on pages with more of them */
const WORDS_END = 640;

/** Where the cube goes on each kind of page, beside the words */
export const getSpot = (mode: Mode, width: number, height: number): Spot => {
  const isShort = height < SHORT;
  const top = isShort ? HEADER_HEIGHT : 0;
  const spot = {
    x: width * (isShort ? 0.74 : 0.71),
    y: isShort ? top + (height - top) / 2 : height * 0.53,
    size: isShort
      ? Math.min((height - top) / ACROSS, width * 0.1)
      : Math.min(height * 0.17, width * 0.105),
  };
  if (mode === "home") return spot;

  const room = width - WORDS_END;
  return { ...spot, x: WORDS_END + room / 2, size: Math.min(spot.size, room / ACROSS_WHOLE) };
};

/** A gap left in the page for it instead, where there's no room beside the words */
export const getGap = (): Spot | null => {
  const rect = document.querySelector("[data-cube-gap]")?.getBoundingClientRect();
  if (!rect?.height) return null;
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    size: Math.min(rect.height, rect.width) / ACROSS,
  };
};
