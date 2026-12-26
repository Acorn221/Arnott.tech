import type { Mode, Spot } from "./piece-pose";

/** How close counts as reaching for it, in pieces from the middle */
export const REACH = 3;

const PHONE_WIDTH = 768;
/** Narrower than this and it would be behind the words */
const ROOM_BESIDE_LIST = 1100;

/** Where the cube goes on each kind of page, beside or below the words */
export const getSpot = (mode: Mode, width: number, height: number): Spot => {
  if (mode === "list") {
    const size = Math.min(height * 0.24, width * 0.15);
    const isBeside = width >= ROOM_BESIDE_LIST;
    return { x: isBeside ? width * 0.97 : width + size * 3, y: height * 0.64, size };
  }
  if (width < PHONE_WIDTH) {
    return { x: width * 0.54, y: height * 0.69, size: width * 0.175 };
  }
  return {
    x: width * (mode === "single" ? 0.76 : 0.71),
    y: height * 0.53,
    size: Math.min(height * 0.17, width * (mode === "single" ? 0.095 : 0.105)),
  };
};

/** A gap left in the page for it instead, where there's no room beside the words */
export const getGap = (): Spot | null => {
  const rect = document.querySelector("[data-cube-gap]")?.getBoundingClientRect();
  if (!rect?.height) return null;
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    size: rect.height * 0.27,
  };
};
