import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useRef } from "react";
import { ACESFilmicToneMapping, MathUtils, PCFShadowMap, type PerspectiveCamera } from "three";

import { useAppDispatch } from "@/store/hooks";
import { addSpins } from "@/store/slices/gameSlice";

import type { CubeController } from "./CubeController";
import { CubeScene } from "./CubeScene";
import { CAMERA, MAX_ROWS, type Mode, PiecePose, type Spot } from "./piece-pose";
import { getGap, getSpot, REACH } from "./spots";

declare global {
  interface Window {
    __cube__?: CubeController;
    __pose__?: PiecePose;
  }
}

const SOLVE_REWARD = 1_000_000;
const MAX_PIXELS = 3_500_000;
const isTouch = window.matchMedia("(pointer: coarse)").matches;

/** Drawn larger than shown where there's room to, as that smooths edges better than antialiasing alone */
const getPixelRatio = (width: number, height: number) => {
  const wanted = MathUtils.clamp(window.devicePixelRatio, isTouch ? 1 : 1.5, 2);
  return Math.max(1, Math.min(wanted, Math.sqrt(MAX_PIXELS / (width * height))));
};

/** Moves the picture, not the cube, so grabbing it still works */
const Framing = ({ pose, mode }: { pose: PiecePose; mode: Mode }) => {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const { width, height } = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  const setDpr = useThree((state) => state.setDpr);
  const lastSize = useRef("");
  const lastScroll = useRef(0);

  useEffect(() => {
    setDpr(getPixelRatio(width, height));
    invalidate();
  }, [setDpr, invalidate, mode, width, height]);

  useFrame((_, delta) => {
    // It leaves from wherever it was
    const gap = getGap(mode);
    const isLeaving = mode === "away" && lastSize.current !== "";
    const goal = isLeaving ? pose.spot : (gap ?? getSpot(mode, width, height));
    // Scrolls with the page, rather than catching up with it
    if (gap) pose.spot = { ...pose.spot, y: pose.spot.y + lastScroll.current - window.scrollY };
    lastScroll.current = window.scrollY;
    const size = `${width}x${height}`;
    const isResized = lastSize.current !== size;
    lastSize.current = size;
    const amount = isResized || !pose.canAnimate ? 1 : 1 - Math.exp(-4 * Math.min(delta, 1 / 30));
    const next = Object.fromEntries(
      (["x", "y", "size"] as const).map((key) => [
        key,
        MathUtils.lerp(pose.spot[key], goal[key], amount),
      ]),
    ) as unknown as Spot;
    pose.spot = next;
    pose.page = { width, height };
    camera.fov = MathUtils.radToDeg(2 * Math.atan(height / next.size / 2 / CAMERA.distance));
    camera.setViewOffset(width, height, width / 2 - next.x, height / 2 - next.y, width, height);
    if (Math.hypot(goal.x - next.x, goal.y - next.y, goal.size - next.size) > 0.3) invalidate();
  }, -1);

  return null;
};

const LET_GO_MS = 900;
/** Longer if they've just been turning it, as they're probably not done */
const LET_GO_AFTER_TURNING_MS = 2500;
const TURNED_RECENTLY_MS = 5000;
const TAPPED_MS = 6000;

/** Brings the cube together while someone's reaching for it */
const Reach = ({ pose, mode }: { pose: PiecePose; mode: Mode }) => {
  const canvas = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    pose.mode = mode;
    pose.isNear = false;
    invalidate();
    if (mode !== "home") return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let isPressed = false;
    let lastPress = -Infinity;
    const cancel = () => {
      clearTimeout(timer);
      timer = undefined;
    };
    const letGoAfter = (ms: number) => {
      timer ??= setTimeout(() => {
        timer = undefined;
        if (isPressed) return letGoAfter(LET_GO_MS);
        pose.isNear = false;
        invalidate();
      }, ms);
    };
    const leave = () => {
      if (!pose.isNear) return;
      const isBusy = performance.now() - lastPress < TURNED_RECENTLY_MS;
      letGoAfter(isBusy ? LET_GO_AFTER_TURNING_MS : LET_GO_MS);
    };
    const track = (e: PointerEvent) => {
      const { x, y, size } = pose.spot;
      const rect = canvas.getBoundingClientRect();
      const distance = Math.hypot(e.clientX - rect.left - x, e.clientY - rect.top - y);
      const isOver = distance < size * REACH * (pose.isNear ? 1.15 : 1);
      if (e.type === "pointerdown") {
        isPressed = isOver;
        lastPress = performance.now();
      }
      if (!isOver) return leave();
      cancel();
      pose.isNear = true;
      if (e.pointerType !== "mouse") letGoAfter(TAPPED_MS);
      invalidate();
    };
    const release = () => {
      isPressed = false;
    };

    window.addEventListener("pointermove", track);
    window.addEventListener("pointerdown", track);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      cancel();
      window.removeEventListener("pointermove", track);
      window.removeEventListener("pointerdown", track);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, [pose, mode, canvas, invalidate]);

  return null;
};

/**
 * Follows any elements with a data-piece, which is where in the list they are.
 * Long lists share pieces, which hop along to whichever row's on screen.
 */
const Rows = ({ pose }: { pose: PiecePose }) => {
  const canvas = useThree((state) => state.gl.domElement);

  useFrame(() => {
    const { left, top, height } = canvas.getBoundingClientRect();
    const fromMiddle = (y: number) => Math.abs(y - height / 2);
    pose.rows.clear();
    for (const element of document.querySelectorAll<HTMLElement>("[data-piece]")) {
      const rect = element.getBoundingClientRect();
      const index = Number(element.dataset.piece);
      const y = rect.top - top + rect.height / 2;
      const other = pose.rows.get(index % MAX_ROWS);
      if (other && fromMiddle(other.y) <= fromMiddle(y)) continue;
      pose.rows.set(index % MAX_ROWS, {
        index,
        x: rect.left - left + 20,
        y,
        isActive: element.matches(":hover, :focus-within"),
      });
    }
  }, -1);

  return null;
};

interface RubiksCubeProps {
  mode: Mode;
  /** Which piece, if there's a single one */
  single?: number;
}

/** Fills the page, behind the words */
export const RubiksCube = ({ mode, single = 0 }: RubiksCubeProps) => {
  const dispatch = useAppDispatch();
  const handleSolve = useCallback(() => {
    dispatch(addSpins(SOLVE_REWARD));
  }, [dispatch]);

  const poseRef = useRef<PiecePose>(null);
  poseRef.current ??= new PiecePose();
  const pose = poseRef.current;

  useEffect(() => {
    pose.single = single;
    if (import.meta.env.DEV) window.__pose__ = pose;
  }, [pose, single]);

  return (
    <div
      className={`fixed inset-0 z-0 ${mode === "away" ? "pointer-events-none" : ""}`}
      role="img"
      aria-label="A Rubik's cube you can turn"
      aria-hidden={mode === "away"}
    >
      <Canvas
        frameloop="demand"
        shadows={{ type: PCFShadowMap }}
        camera={{ position: [0, CAMERA.height, CAMERA.distance], fov: 25 }}
        gl={{ antialias: true, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1.12 }}
      >
        <Suspense fallback={null}>
          <Reach pose={pose} mode={mode} />
          <Framing pose={pose} mode={mode} />
          {mode === "list" && <Rows pose={pose} />}
          <CubeScene pose={pose} isAway={mode === "away"} onSolve={handleSolve} />
        </Suspense>
      </Canvas>
    </div>
  );
};
