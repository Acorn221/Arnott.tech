import type { Mode, Spot } from "./piece-pose";

/** How close counts as reaching for it, in pieces from the middle */
export const REACH = 3;

/** How far across it is in pieces, while it's apart */
const ACROSS = 6.4;
/** Any shorter, like a phone on its side, and it has to be kept below the header */
const SHORT = 700;
const HEADER_HEIGHT = 64;
/** Narrower than this and it would be behind the words */
const ROOM_BESIDE_LIST = 1100;

/** Where the cube goes on each kind of page, beside or below the words */
export const getSpot = (mode: Mode, width: number, height: number): Spot => {
  if (mode === "list") {
    const size = Math.min(height * 0.24, width * 0.15);
    const isBeside = width >= ROOM_BESIDE_LIST;
    return { x: isBeside ? width * 0.97 : width + size * 3, y: height * 0.64, size };
  }
  if (height < SHORT) {
    const room = height - HEADER_HEIGHT;
    const isSingle = mode === "single";
    return {
      x: width * (isSingle ? 0.8 : 0.74),
      y: HEADER_HEIGHT + room / 2,
      size: Math.min(room / (isSingle ? 4.6 : ACROSS), width * 0.1),
    };
  }
  return {
    x: width * (mode === "single" ? 0.76 : 0.71),
    y: height * 0.53,
    size: Math.min(height * 0.17, width * (mode === "single" ? 0.095 : 0.105)),
  };
};

/** A gap left in the page for it instead, where there's no room beside the words */
export const getGap = (mode: Mode): Spot | null => {
  const rect = document.querySelector("[data-cube-gap]")?.getBoundingClientRect();
  if (!rect?.height) return null;
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    size: mode === "single" ? rect.height * 0.27 : Math.min(rect.height, rect.width) / ACROSS,
  };
};
