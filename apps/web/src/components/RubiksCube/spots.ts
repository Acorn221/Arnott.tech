import type { Mode, Spot } from "./piece-pose";

/** How close counts as reaching for it, in pieces from the middle */
export const REACH = 3;

/** How far across it is in pieces, while it's apart */
const ACROSS = 6.4;
/** Any shorter, like a phone on its side, and it has to be kept below the header */
const SHORT = 700;
const HEADER_HEIGHT = 64;

/** Where the cube goes on each kind of page, beside the words */
export const getSpot = (mode: Mode, width: number, height: number): Spot => {
  // Off to the side, out of the way of the words
  if (mode === "whole") {
    return { x: width * 0.97, y: height * 0.64, size: Math.min(height * 0.24, width * 0.15) };
  }
  if (height < SHORT) {
    const room = height - HEADER_HEIGHT;
    return {
      x: width * 0.74,
      y: HEADER_HEIGHT + room / 2,
      size: Math.min(room / ACROSS, width * 0.1),
    };
  }
  return {
    x: width * 0.71,
    y: height * 0.53,
    size: Math.min(height * 0.17, width * 0.105),
  };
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
