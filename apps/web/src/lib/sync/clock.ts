const STORAGE_KEY = "clock-offset";
/** Most clocks are closer than this, and then tabs agree best if we leave them alone */
const MIN_OFFSET_MS = 1000;

const readOffset = () => {
  try {
    const offset = Number(localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(offset) ? offset : 0;
  } catch {
    // Storage can be blocked
    return 0;
  }
};

let offset = readOffset();

// Only one tab talks to the server, but they all have the same clock
window.addEventListener("storage", ({ key }) => {
  if (key === STORAGE_KEY || key === null) offset = readOffset();
});

/** The time, even if this computer's clock is wrong */
export const getTime = () => Date.now() + offset;

/** A slow page can take seconds to get to the answer, so a clock's only wrong if it was never this time */
export const setServerTime = (time: number, askedAt: number) => {
  if (!Number.isFinite(time)) return;
  const difference = time < askedAt ? time - askedAt : Math.max(0, time - Date.now());
  offset = Math.abs(difference) < MIN_OFFSET_MS ? 0 : difference;
  try {
    localStorage.setItem(STORAGE_KEY, String(offset));
  } catch {
    // As above
  }
};
