import { getTime } from "@/lib/sync/clock";
import { type SavedState, SignalingTransport } from "@/lib/sync/transports/signaling";

import { isSolved, scramble, SOLVED } from "./cube";
import { addTurn, setCounts } from "./cube-counts";
import { CubeLog, isAfter } from "./cube-log";
import type { CubeController } from "./CubeController";
import { type CubeMessage, decode, encode, isLeftView, type LayerDrag, type LeftView } from "./messages";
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
  /** How it was last left, or null if nobody's ever turned it */
  let lastView: LeftView | null = null;
  /** Turns we've made that the server hasn't counted */
  let uncounted = 0;
  let nextDrag: LayerDrag | null = null;
  let nextView: Pick<LeftView, "view" | "at"> | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let sendTimer: ReturnType<typeof setTimeout> | undefined;

  const send = (message: CubeMessage) => transport.broadcast(encode(message));

  const showState = () => {
    if (log) controller.setState(log.state);
  };

  const flush = () => {
    sendTimer = undefined;
    if (nextView && log) {
      lastView = { ...nextView, clock: log.tick(), by: player };
      send({ type: "view", ...lastView });
      saveSoon();
    }
    if (nextDrag) send({ type: "drag", drag: nextDrag });
    nextView = null;
    nextDrag = null;
  };
  const sendSoon = () => {
    sendTimer ??= setTimeout(flush, SEND_INTERVAL_MS);
  };

  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    if (!log || isOffline) return;
    // The server ignores any of this that it already has something newer than
    const isSent = transport.save({
      data: log.state,
      ...log.latest,
      view: lastView ?? undefined,
      turns: uncounted,
    });
    if (isSent) uncounted = 0;
  };
  const saveSoon = () => {
    saveTimer ??= setTimeout(save, SAVE_DELAY_MS);
  };
  const saveIfHidden = () => {
    if (document.visibilityState === "hidden") save();
  };

  const receiveView = (theirs: LeftView) => {
    if (!log?.isPlausible(theirs.clock)) return;
    log.observe(theirs.clock);
    if (controller.isOrbiting || (lastView && !isAfter(theirs, lastView))) return;
    const { view, clock, by } = theirs;
    const at = Math.min(theirs.at ?? Infinity, getTime());
    lastView = { view, at, clock, by };
    controller.setView(view, at);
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
        receiveView(message);
        break;
    }
  };

  /** Our own turns stay, on top of whatever's been saved since */
  const receiveSaved = ({ saved, savedOrder, savedView }: SavedState) => {
    if (isLeftView(savedView)) receiveView(savedView);
    if (!isState(saved)) return;
    log?.mergeState(saved, savedOrder ?? { clock: 0, by: "" });
    showState();
  };

  transport.onCounts = ({ turns, solves }) => setCounts({ turns: turns + uncounted, solves });
  transport.onWelcome = (welcome) => {
    const { saved, savedOrder, savedView } = welcome;
    if (!log || isOffline) {
      log = new CubeLog(player, isState(saved) ? saved : scramble(), isState(saved) ? savedOrder : undefined);
      isOffline = false;
      uncounted = 0;
      // First, so it's never seen any other way up
      if (isLeftView(savedView)) receiveView(savedView);
      showState();
    } else {
      receiveSaved(welcome);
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
    if (lastView) transport.send(peer, encode({ type: "view", ...lastView }));
  };
  transport.onPeerUnreachable = (peer) => controller.unfollow(peer);
  transport.onReceive = (peer, data) => {
    const message = decode(data);
    if (message) receive(peer, message);
  };

  controller.onMove = (move) => {
    nextDrag = null;
    if (!log) return;
    send({ type: "turn", session: log.sessionId, turn: log.add(move) });
    uncounted++;
    addTurn();
    // Straight away, or it wouldn't count if someone turned it again before the next save
    if (isSolved(log.state)) save();
    else saveSoon();
  };
  controller.onDrag = (drag) => {
    nextDrag = drag;
    if (drag) sendSoon();
    else send({ type: "release" });
  };
  controller.onView = (view, at) => {
    nextView = { view, at };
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
    setCounts(null);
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
