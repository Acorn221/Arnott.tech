import { type SavedState, SignalingTransport } from "@/lib/sync/transports/signaling";

import { scramble, SOLVED } from "./cube";
import { CubeLog, isAfter } from "./cube-log";
import type { CubeController } from "./CubeController";
import { type CubeMessage, decode, encode, type LayerDrag, type View } from "./messages";
import { isState } from "./twist";

const SEND_INTERVAL_MS = 33;
/** How long to wait for the server before showing a cube anyway */
const SERVER_WAIT_MS = 400;
/** How often to save turns, so there isn't one for each */
const SAVE_DELAY_MS = 2000;

/**
 * Share the cube with everyone else on the page, directly between browsers.
 * The server only keeps the last state, for whoever comes next.
 */
export const shareCube = (controller: CubeController) => {
  const player = crypto.randomUUID().slice(0, 8);
  const transport = new SignalingTransport({ roomId: "cube" });
  let log: CubeLog | null = null;
  let isOffline = false;
  let lastView = { clock: 0, by: "" };
  let nextDrag: LayerDrag | null = null;
  let nextView: View | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let sendTimer: ReturnType<typeof setTimeout> | undefined;

  const send = (message: CubeMessage) => transport.broadcast(encode(message));

  const showState = () => {
    if (log) controller.setState(log.state);
  };

  const flush = () => {
    sendTimer = undefined;
    if (nextView && log) {
      lastView = { clock: log.tick(), by: player };
      send({ type: "view", view: nextView, ...lastView });
    }
    if (nextDrag) send({ type: "drag", drag: nextDrag });
    nextView = null;
    nextDrag = null;
  };
  const sendSoon = () => {
    sendTimer ??= setTimeout(flush, SEND_INTERVAL_MS);
  };

  const save = () => {
    saveTimer = undefined;
    // The server ignores this if it already has something newer
    if (log && !isOffline) transport.save(log.state, log.latest);
  };
  const saveIfHidden = () => {
    if (document.visibilityState === "hidden") save();
  };

  const receive = (peer: string, message: CubeMessage) => {
    switch (message.type) {
      case "snapshot": {
        const { folded, turns } = message.snapshot;
        if (!log || ![folded, ...turns].every(({ clock }) => log?.isPlausible(clock))) break;
        log.merge(message.snapshot);
        showState();
        break;
      }
      case "turn":
        if (log?.sessionId === message.session && log.isPlausible(message.turn.clock)) {
          controller.play(log.receive(message.turn), peer);
        }
        break;
      case "drag":
        controller.follow(message.drag, peer);
        break;
      case "release":
        controller.unfollow(peer);
        break;
      case "view":
        if (!log?.isPlausible(message.clock)) break;
        log.observe(message.clock);
        if (controller.isOrbiting || !isAfter(message, lastView)) break;
        lastView = { clock: message.clock, by: message.by };
        controller.setView(message.view);
        break;
    }
  };

  /** Our own turns stay, on top of whatever's been saved since */
  const receiveSaved = ({ saved, savedOrder }: SavedState) => {
    if (!isState(saved)) return;
    log?.mergeState(saved, savedOrder ?? { clock: 0, by: "" });
    showState();
  };

  transport.onWelcome = ({ saved, savedOrder }) => {
    if (!log || isOffline) {
      log = new CubeLog(player, isState(saved) ? saved : scramble(), isState(saved) ? savedOrder : undefined);
      isOffline = false;
      showState();
    } else {
      receiveSaved({ saved, savedOrder });
    }
    save();
  };
  transport.onSaved = receiveSaved;
  transport.onStateChange = (state) => {
    if (state !== "disconnected" || log) return;
    isOffline = true;
    // Solved in development, to show the worlds inside without running the server
    log = new CubeLog(player, import.meta.env.DEV ? SOLVED : scramble());
    showState();
  };
  transport.onPeerReachable = (peer) => {
    if (!log) return;
    const message = { type: "snapshot" as const, snapshot: log.getSnapshot() };
    transport.send(peer, encode(message));
  };
  transport.onPeerUnreachable = (peer) => controller.unfollow(peer);
  transport.onReceive = (peer, data) => {
    const message = decode(data);
    if (message) receive(peer, message);
  };

  controller.onMove = (move) => {
    nextDrag = null;
    if (log) send({ type: "turn", session: log.sessionId, turn: log.add(move) });
    saveTimer ??= setTimeout(save, SAVE_DELAY_MS);
  };
  controller.onDrag = (drag) => {
    nextDrag = drag;
    if (drag) sendSoon();
    else send({ type: "release" });
  };
  controller.onView = (view) => {
    nextView = view;
    sendSoon();
  };

  const serverTimer = setTimeout(() => {
    if (!log) controller.setState(scramble());
  }, SERVER_WAIT_MS);

  window.addEventListener("pagehide", save);
  document.addEventListener("visibilitychange", saveIfHidden);
  transport.connect().catch(() => undefined);

  return () => {
    save();
    window.removeEventListener("pagehide", save);
    document.removeEventListener("visibilitychange", saveIfHidden);
    clearTimeout(saveTimer);
    clearTimeout(sendTimer);
    clearTimeout(serverTimer);
    controller.onMove = null;
    controller.onDrag = null;
    controller.onView = null;
    void transport.disconnect();
  };
};
