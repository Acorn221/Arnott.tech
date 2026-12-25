import { store } from "@/store";
import { restoreState } from "@/store/slices/gameSlice";

import { decodeGameState, encodeGameState } from "./stateCodec";

const SAVED_GAME = "game-before-reload";

/** Each deploy removes the old files, so a tab from before it can't open new pages */
export const reloadWhenOutdated = () => {
  try {
    const saved = sessionStorage.getItem(SAVED_GAME);
    sessionStorage.removeItem(SAVED_GAME);
    const game = saved && decodeGameState(saved);
    if (game) store.dispatch(restoreState(game));
  } catch {
    // Storage can be blocked, the game just starts again
  }

  const reload = async () => {
    const script = document.querySelector('script[type="module"][src]')?.getAttribute("src");
    const response = await fetch("/", { cache: "no-store" });
    if (!script || !response.ok || (await response.text()).includes(script)) return;

    const { game } = store.getState();
    try {
      if (game.shopUnlocked) {
        sessionStorage.setItem(SAVED_GAME, encodeGameState(game.spinCount, game.upgrades));
      }
    } catch {
      // As above
    }
    window.location.reload();
  };

  window.addEventListener("vite:preloadError", () => {
    // Offline, so there's nothing newer to load
    reload().catch(() => undefined);
  });
};
