import { Environment, Lightformer } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { use, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  type BufferGeometry,
  Color,
  Euler,
  type Group,
  InstancedBufferAttribute,
  type InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector2,
  Vector3,
} from "three";

import { getTime } from "@/lib/sync/clock";

import { applyMove, CUBIES, getStickerIndex, SOLVED, STICKERS, type Vec } from "./cube";
import { CubeController } from "./CubeController";
import { createTileGeometry } from "./geometry";
import {
  CENTERS,
  createMagnetGeometry,
  createScrewGeometry,
  createSpringGeometry,
  placeSpring,
  SCREW_MATRICES,
  SPRING,
} from "./hardware";
import { createMaterials, SPRING_SHADOW, surfacePixels } from "./materials";
import { MAGNET } from "./piece-mesh";
import type { PiecePose } from "./piece-pose";
import { cubeShapes, MAGNETS, type Part, PIECE_PARTS } from "./pieces";
import { shareCube } from "./share-cube";
import { createStudio } from "./studio";
import { createWorlds, getUp, WINDOWS_PER_WORLD } from "./worlds";
import { WINDOW_HEIGHT } from "./worlds/shader";
import { WorldsPass } from "./WorldsPass";

/** Measured colours of real plastic are duller than you'd think */
const COLORS: Record<string, Color> = {
  R: new Color("#a90d18"),
  O: new Color("#dc3c02"),
  // Leaves room for reflections to be brighter than it is
  W: new Color("#b3b2ab"),
  Y: new Color("#e29a00"),
  G: new Color("#056b30"),
  B: new Color("#08339a"),
};

/** One close lamp, split up so its shadows blur with distance like a real one's */
const LAMP: Vec[] = [
  [-3.6, 4.6, 7.4],
  [-2.4, 4.9, 8.2],
  [-3.4, 3.7, 8.4],
  [-2.5, 4.1, 7.2],
];

/** Light from all round, too even to show up as a reflection */
const FILL = 1.8;

/** Panels and strips placed where each side of the cube reflects them */
const STUDIO: { position: Vec; scale: [number, number]; intensity: number }[] = [
  // Behind and above, for the top
  { position: [-3.5, 7, -4], scale: [1.6, 6], intensity: 3.2 },
  { position: [2.5, 7, -5], scale: [0.6, 6], intensity: 3.2 },
  // Either side
  { position: [-8, -2, 0], scale: [0.8, 8], intensity: 3.2 },
  { position: [-6.5, -2, -5], scale: [0.5, 8], intensity: 3.2 },
  { position: [8, -2, 0.5], scale: [0.8, 8], intensity: 3.2 },
  { position: [6, -2, 5.5], scale: [0.5, 8], intensity: 3.2 },
  // Low in front, like light off a table
  { position: [-2, -6, 6], scale: [1, 5], intensity: 4 },
];

const MAX_FRAME_SECONDS = 1 / 30;
const RIM = 0.12;
/** Drawn to the lamps, but not the page */
const SHADOW_ONLY = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });

const wobble = (i: number, salt: number) => {
  const n = Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return (n - Math.floor(n)) * 2 - 1;
};

/** Stuck on by hand, so all a little off */
const TILES = STICKERS.map(({ position, normal }, i): Part => {
  const facing = new Quaternion().setFromUnitVectors(
    new Vector3(0, 0, 1),
    new Vector3(...normal),
  );
  const offset = new Vector3(wobble(i, 1) * 0.013, wobble(i, 2) * 0.013, 0.4925);
  const crooked = new Quaternion().setFromEuler(
    new Euler(0, 0, wobble(i, 3) * Math.abs(wobble(i, 5)) * 0.045),
  );
  const size = 1 + wobble(i, 8) * 0.008;
  return {
    position,
    matrix: new Matrix4().compose(
      offset.applyQuaternion(facing).add(new Vector3(...position)),
      facing.multiply(crooked),
      new Vector3(size, size, 1),
    ),
  };
});

/** Pieces sit a little loose, by less than the gap between them */
const LOOSENESS = CUBIES.map((position, i) => {
  const center = new Vector3(...position);
  const tilt = new Euler(
    wobble(i, 11) * 0.007,
    wobble(i, 12) * 0.007,
    wobble(i, 13) * 0.007,
  );
  const shift = new Vector3(wobble(i, 14), wobble(i, 15), wobble(i, 16));
  return new Matrix4()
    .makeTranslation(center.clone().addScaledVector(shift, 0.004))
    .multiply(new Matrix4().makeRotationFromEuler(tilt))
    .multiply(new Matrix4().makeTranslation(center.negate()));
});

const WINDOWS = STICKERS.map(({ position, normal }) => {
  const facing = new Quaternion().setFromUnitVectors(
    new Vector3(0, 0, 1),
    new Vector3(...normal),
  );
  return new Matrix4().compose(
    new Vector3(...position).addScaledVector(new Vector3(...normal), WINDOW_HEIGHT),
    facing,
    new Vector3(1, 1, 1),
  );
});

const PARTS = [...PIECE_PARTS, MAGNETS, TILES];
const TILE_MESH = PARTS.length - 1;
/** Which piece each part belongs to */
const OWNERS = PARTS.map((parts) =>
  parts.map(({ position }) =>
    CUBIES.findIndex((cubie) => cubie.every((n, i) => n === position[i])),
  ),
);

type Axes = CubeController["pieces"][number]["axes"];

const toCurrent = ([x, y, z]: Vec, [a, b, c]: Axes) =>
  a.map((n, i) => n * x + b[i] * y + c[i] * z) as Vec;

const addWear = (geometry: BufferGeometry, count: number, salt: number) => {
  const offsets = Array.from({ length: count * 2 }, (_, i) => wobble(i, salt));
  geometry.setAttribute(
    "wearOffset",
    new InstancedBufferAttribute(new Float32Array(offsets), 2),
  );
};

/** Slide a piece outwards, tumbling around its own middle */
const getApart = (position: Vec, spread: number) => {
  const isCenter = position.filter(Boolean).length === 1;
  const center = new Vector3(...position);
  const [x, y, z] = position;
  const seed = (x + 1) * 9 + (y + 1) * 3 + z + 1;
  const tumble = isCenter ? 0 : spread * 0.55;
  const matrix = new Matrix4().makeRotationFromEuler(
    new Euler(
      wobble(seed, 6) * tumble,
      wobble(seed, 7) * tumble,
      wobble(seed, 8) * tumble,
    ),
  );
  const outward = 1 + spread * (isCenter ? 0.6 : 0.95);
  return matrix.setPosition(
    center
      .clone()
      .multiplyScalar(outward)
      .sub(center.applyMatrix4(matrix)),
  );
};

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const darkPage = window.matchMedia("(prefers-color-scheme: dark)");
const canAnimate = () => !reducedMotion.matches;

/** In development, ?solve gives you your own cube one turn from solved, and ?solved a solved one */
const PRACTICE_STATE = import.meta.env.DEV
  ? {
      "?solve": applyMove(SOLVED, { axis: 1, layer: 1, turns: 1 }),
      "?solved": SOLVED,
    }[window.location.search]
  : undefined;

const AXES = [
  new Vector3(1, 0, 0),
  new Vector3(0, 1, 0),
  new Vector3(0, 0, 1),
];

const HOLD_MS = 280;
const HOLD_MOVE_PX = 8;
/** Far enough to include pieces that are floating around it, in pieces from the middle */
const TOUCH_REACH = 3.4;

/**
 * With a mouse, layers turn when dragged, and so does the whole cube from beside it.
 * There's little room beside it on a phone, so two fingers turn the whole cube, or just
 * one while there are worlds to look at. Layers can still be turned then, after a hold.
 */
const usePointer = (controller: CubeController, pose: PiecePose) => {
  const canvas = useThree((state) => state.gl.domElement);

  useEffect(() => {
    const pointers = new Map<number, Vector2>();
    let hold: { start: Vector2; timer: ReturnType<typeof setTimeout> } | null = null;
    const toPointer = (e: { clientX: number; clientY: number }) =>
      new Vector2(e.clientX, e.clientY);

    const isTouchable = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
      const rect = canvas.getBoundingClientRect();
      return pose.getDistance(clientX - rect.left, clientY - rect.top) < TOUCH_REACH;
    };

    const getMiddle = () => {
      const all = [...pointers.values()];
      return all.reduce((sum, at) => sum.add(at), new Vector2()).divideScalar(all.length);
    };
    const stopHold = () => {
      if (hold) clearTimeout(hold.timer);
      hold = null;
    };
    const startHold = (start: Vector2) => {
      const timer = setTimeout(() => {
        hold = null;
        controller.cancelDrag();
        controller.pointerDown(start, performance.now(), pose.isWhole);
        navigator.vibrate?.(10);
      }, HOLD_MS);
      hold = { start, timer };
    };

    let mouse: Vector2 | null = null;

    const updateCursor = () => {
      const isOver = mouse !== null && controller.isOver(mouse);
      controller.setHovered(isOver && !controller.isLocked);
      canvas.style.cursor = controller.isLocked
        ? "not-allowed"
        : controller.isDragging
          ? "grabbing"
          : isOver
            ? "grab"
            : "move";
    };
    const setCursor = (e: PointerEvent) => {
      mouse = e.pointerType === "mouse" ? toPointer(e) : null;
      updateCursor();
    };
    const handleDown = (e: PointerEvent) => {
      if (pointers.size > 1 || e.button !== 0 || controller.isLocked) return;
      const isTouch = e.pointerType === "touch";
      const isSecond = pointers.size === 1;
      if (isSecond && !isTouch) return;
      // They're scrolling
      if (isTouch && !isSecond && !isTouchable(e)) return;
      const pointer = toPointer(e);
      pointers.set(e.pointerId, pointer);
      canvas.setPointerCapture(e.pointerId);
      stopHold();
      if (isSecond) controller.cancelDrag();
      const isLooking = isSecond || (isTouch && controller.isOpen);
      controller.pointerDown(getMiddle(), e.timeStamp, !isLooking && pose.isWhole);
      if (isLooking && !isSecond && controller.isOver(pointer)) startHold(pointer);
      setCursor(e);
    };
    const handleMove = (e: PointerEvent) => {
      if (pointers.has(e.pointerId)) {
        const pointer = toPointer(e);
        pointers.set(e.pointerId, pointer);
        if (hold && pointer.distanceTo(hold.start) > HOLD_MOVE_PX) stopHold();
        controller.pointerMove(getMiddle(), e.timeStamp);
      }
      setCursor(e);
    };
    const handleUp = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return;
      stopHold();
      controller.pointerUp(e.timeStamp);
      setCursor(e);
    };
    const handleLeave = () => {
      mouse = null;
      updateCursor();
    };
    // Or it would scroll the page instead, which still works from anywhere else
    const handleTouchStart = (e: TouchEvent) => {
      if (e.cancelable && [...e.touches].some(isTouchable)) e.preventDefault();
    };

    canvas.style.touchAction = "pan-y";
    controller.onLockChange = updateCursor;
    updateCursor();
    canvas.addEventListener("pointerdown", handleDown);
    canvas.addEventListener("pointermove", handleMove);
    canvas.addEventListener("pointerup", handleUp);
    canvas.addEventListener("pointercancel", handleUp);
    canvas.addEventListener("pointerleave", handleLeave);
    canvas.addEventListener("touchstart", handleTouchStart, { passive: false });
    return () => {
      stopHold();
      controller.onLockChange = null;
      canvas.removeEventListener("pointerdown", handleDown);
      canvas.removeEventListener("pointermove", handleMove);
      canvas.removeEventListener("pointerup", handleUp);
      canvas.removeEventListener("pointercancel", handleUp);
      canvas.removeEventListener("pointerleave", handleLeave);
      canvas.removeEventListener("touchstart", handleTouchStart);
    };
  }, [canvas, controller, pose]);
};

interface CubeSceneProps {
  pose: PiecePose;
  /** Off the page while something else has our attention */
  isAway: boolean;
  onSolve: () => void;
}

export const CubeScene = ({ pose, isAway, onSolve }: CubeSceneProps) => {
  const group = useRef<Group>(null);
  const meshes = useRef<(InstancedMesh | null)[]>([]);
  const drawnState = useRef("");
  const windows = useRef<Group>(null);
  /** Which stickers each world is behind */
  const members = useRef<number[][]>([]);
  const placedState = useRef("");
  const areWorldsReady = useRef(false);
  const prepareWorlds = useRef<(() => void) | null>(null);
  const wasOpen = useRef(false);
  const core = useRef<Group>(null);
  const screws = useRef<InstancedMesh>(null);
  const springs = useRef<InstancedMesh>(null);
  const shadows = useRef<(InstancedMesh | null)[]>([]);
  const wasWanted = useRef(false);

  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const canvas = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);

  const surface = use(surfacePixels);
  const studio = useMemo(() => createStudio(gl), [gl]);
  useEffect(() => () => studio.dispose(), [studio]);
  const { tile, plastic, core: corePlastic, steel, spring, nickel, exposure, rim } = useMemo(
    () => createMaterials(surface, studio.texture),
    [surface, studio],
  );
  const { pieces, core: coreShape } = use(cubeShapes);
  const geometries = useMemo(() => {
    const tileGeometry = createTileGeometry();
    addWear(tileGeometry, TILES.length, 4);
    for (const [i, { geometry }] of pieces.entries()) {
      const { length } = PIECE_PARTS[i];
      addWear(geometry, length, 6 + i);
      geometry.setAttribute(
        "openness",
        new InstancedBufferAttribute(new Float32Array(length * 3), 3),
      );
    }
    const magnetGeometry = createMagnetGeometry(MAGNET.radius);
    addWear(magnetGeometry, MAGNETS.length, 5);
    return [
      ...pieces.map(({ geometry }) => geometry),
      magnetGeometry,
      tileGeometry,
    ];
  }, [pieces]);
  const [screwGeometry, springGeometry] = useMemo(() => [createScrewGeometry(), createSpringGeometry()], []);
  // They're always in the same places as what they're the shadows of
  useLayoutEffect(() => {
    for (const [i, shadow] of shadows.current.entries()) {
      const mesh = meshes.current[i];
      if (shadow && mesh) shadow.instanceMatrix = mesh.instanceMatrix;
    }
  }, [pieces]);
  // Black plastic would disappear into a dark page
  useEffect(() => {
    const update = () => {
      rim.value = darkPage.matches ? RIM : 0;
      invalidate();
    };
    update();
    darkPage.addEventListener("change", update);
    return () => darkPage.removeEventListener("change", update);
  }, [rim, invalidate]);

  const controller = useMemo(
    () =>
      new CubeController(SOLVED, camera, () =>
        canvas.getBoundingClientRect(),
      ),
    [camera, canvas],
  );

  usePointer(controller, pose);

  const worlds = useMemo(createWorlds, []);
  useEffect(() => {
    let compiled: Promise<unknown> | null = null;
    // Can take seconds, so only once someone might see them
    prepareWorlds.current = () => {
      if (compiled || !windows.current) return;
      compiled = gl.compileAsync(windows.current, camera, scene).then(() => {
        areWorldsReady.current = true;
        invalidate();
      });
    };
    return () => {
      prepareWorlds.current = null;
      areWorldsReady.current = false;
      void Promise.resolve(compiled).finally(() => worlds.dispose());
    };
  }, [worlds, gl, camera, scene, invalidate]);

  // Compiled in the background, or the whole page would freeze when they're first drawn
  const isReady = useRef(false);
  useEffect(() => {
    let isCurrent = true;
    const parts = group.current?.children.filter((child) => child !== windows.current) ?? [];
    void Promise.all(parts.map((part) => gl.compileAsync(part, camera, scene))).then(() => {
      if (!isCurrent) return;
      isReady.current = true;
      invalidate();
    });
    return () => {
      isCurrent = false;
    };
  }, [gl, camera, scene, invalidate]);

  useEffect(() => {
    controller.onSolve = onSolve;
    return () => {
      controller.onSolve = null;
    };
  }, [controller, onSolve]);

  useEffect(() => {
    controller.onChange = () => invalidate();
    if (import.meta.env.DEV) window.__cube__ = controller;

    const share = () => {
      if (!PRACTICE_STATE) return shareCube(controller);
      controller.setState(PRACTICE_STATE);
      return () => undefined;
    };
    const unshare = share();

    return () => {
      unshare();
      controller.onChange = null;
    };
  }, [controller, invalidate]);

  useEffect(() => {
    controller.setVisible(!isAway, canAnimate());
  }, [controller, isAway]);

  /** Give each window the world of its sticker's colour, and its part of the view */
  const assignWindows = () => {
    placedState.current = controller.state;
    members.current = worlds.worlds.map(() => []);
    for (const [i, { position, normal }] of STICKERS.entries()) {
      const { axes } = controller.pieces[OWNERS[TILE_MESH][i]];
      const sticker = {
        position: toCurrent(position, axes),
        normal: toCurrent(normal, axes),
      };
      const color = controller.state[getStickerIndex(sticker.position, sticker.normal)];
      const which = worlds.worlds.findIndex((world) => world.color === color);
      const [x, y, z] = axes.map((axis) => new Vector3(...axis));
      const right = new Vector3()
        .setFromMatrixColumn(WINDOWS[i], 0)
        .applyMatrix4(new Matrix4().makeBasis(x, y, z));
      worlds.worlds[which].place(members.current[which].length, sticker, getUp(controller.state, color), right);
      members.current[which].push(i);
    }
  };

  const moveWindows = (placed: Matrix4[]) => {
    const matrix = new Matrix4();
    for (const [which, stickers] of members.current.entries()) {
      const mesh = windows.current?.children[which] as InstancedMesh | undefined;
      if (!mesh) continue;
      for (const [i, sticker] of stickers.entries()) {
        const piece = placed[OWNERS[TILE_MESH][sticker]];
        mesh.setMatrixAt(i, matrix.multiplyMatrices(piece, WINDOWS[sticker]));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  };

  /** Screws stay in their centers, and springs stretch and bend to reach them */
  const moveHardware = (placed: Matrix4[]) => {
    if (!screws.current || !springs.current) return;
    const reaches = springGeometry.getAttribute("reach");
    const leans = springGeometry.getAttribute("lean");
    for (const [i, piece] of CENTERS.entries()) {
      screws.current.setMatrixAt(i, new Matrix4().multiplyMatrices(placed[piece], SCREW_MATRICES[i]));

      const { position } = controller.pieces[piece];
      const side = new Vector3(...position);
      const turn = controller.getTurn(position);
      if (turn) side.applyAxisAngle(AXES[turn.axis], turn.angle);
      const resting = side.clone().multiplyScalar(SPRING.end);
      const letGo = pose.getLetGo(piece);
      const outwards = new Vector3(...CUBIES[piece]);
      const along = outwards.clone().transformDirection(placed[piece]).lerp(side, letGo);
      const end = outwards
        .multiplyScalar(SPRING.end)
        .applyMatrix4(placed[piece])
        .sub(pose.core)
        .lerp(resting, letGo);
      const { matrix, reach, lean } = placeSpring(side, end, along);
      springs.current.setMatrixAt(i, matrix);
      reaches.setXYZ(i, ...reach.toArray());
      leans.setXY(i, lean.x, lean.y);
    }
    screws.current.instanceMatrix.needsUpdate = true;
    springs.current.instanceMatrix.needsUpdate = true;
    reaches.needsUpdate = true;
    leans.needsUpdate = true;
  };

  useFrame((_, delta) => {
    if (!group.current) return;
    const seconds = Math.min(delta, MAX_FRAME_SECONDS);
    controller.isTogether = pose.mode !== "home" || pose.isWhole;
    const now = getTime();
    const isMoving = controller.step(seconds, now);
    pose.isInUse = controller.isInUse;
    if (wasWanted.current && !pose.isWanted) controller.rest();
    wasWanted.current = pose.isWanted;

    // Lets the last turn click home before opening
    const isOpen =
      controller.isOpen && pose.canOpenWorlds && areWorldsReady.current && (wasOpen.current || !controller.turning);
    wasOpen.current = isOpen;
    const isAnimated = canAnimate();
    const { isShown, isCovered } = worlds.step(seconds, now, isOpen, isAnimated);

    group.current.quaternion
      .setFromAxisAngle(AXES[controller.leanAxis], controller.lean)
      .premultiply(controller.orientation);

    pose.canAnimate = isAnimated;
    const isPosing =
      controller.hasState &&
      pose.step(controller, group.current.quaternion, controller.lift, isShown, seconds, now);
    group.current.visible = controller.hasState && isReady.current && !pose.isGone;
    if (isReady.current && controller.mightOpen) prepareWorlds.current?.();
    group.current.position.copy(pose.kick);
    group.current.position.y += controller.lift;
    core.current?.position.copy(pose.core);
    exposure.value = pose.exposure;

    const placements = controller.pieces.map(({ position, axes }, i) => {
      const [x, y, z] = axes.map((axis) => new Vector3(...axis));
      const own = new Matrix4().makeBasis(x, y, z);
      const moved = new Matrix4();
      const spread = controller.getSpread();
      if (spread > 0) moved.premultiply(getApart(position, spread));
      const placed = pose.getMatrix(i);
      if (placed) moved.premultiply(placed);
      const turn = controller.getTurn(position);
      if (turn) {
        moved.premultiply(new Matrix4().makeRotationAxis(AXES[turn.axis], turn.angle));
      }
      // Not loose like the pieces are, or the view wouldn't line up
      const window = moved.multiply(own);
      // Straight while covered, so none of them poke through the windows
      const matrix = window.clone();
      if (!isCovered) matrix.multiply(LOOSENESS[i]);
      return { own, window, matrix, openness: controller.getOpenness(position, Math.max(spread, pose.getApart(i))) };
    });

    const matrix = new Matrix4();
    const axis = new Vector3();
    for (const [i, parts] of PARTS.entries()) {
      const mesh = meshes.current[i];
      if (!mesh) continue;
      const openness = mesh.geometry.getAttribute("openness");
      for (const [j, part] of parts.entries()) {
        const placement = placements[OWNERS[i][j]];
        mesh.setMatrixAt(j, matrix.multiplyMatrices(placement.matrix, part.matrix));
        if (!openness) continue;
        // The shader needs this along the piece's own axes
        matrix.multiplyMatrices(placement.own, part.matrix);
        for (let k = 0; k < 3; k++) {
          axis.setFromMatrixColumn(matrix, k);
          const amount = placement.openness.reduce(
            (sum, n, l) => sum + n * Math.abs(axis.getComponent(l)),
            0,
          );
          openness.setComponent(j, k, amount);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (openness) openness.needsUpdate = true;
    }

    moveHardware(placements.map(({ window }) => window));

    const tiles = meshes.current[TILE_MESH];
    if (tiles && drawnState.current !== controller.state) {
      for (const [i, { position, normal }] of STICKERS.entries()) {
        const { axes } = controller.pieces[OWNERS[TILE_MESH][i]];
        const at = getStickerIndex(toCurrent(position, axes), toCurrent(normal, axes));
        tiles.setColorAt(i, COLORS[controller.state[at]]);
      }
      if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
      drawnState.current = controller.state;
    }

    // The windows cover everything, so anything still showing would stick out from behind them
    for (const [i, mesh] of meshes.current.entries()) {
      if (mesh) mesh.visible = !isCovered || (i !== TILE_MESH && (controller.turning !== null || !pose.isWhole));
      const shadow = shadows.current[i];
      if (shadow && mesh) shadow.visible = mesh.visible;
    }
    if (windows.current) windows.current.visible = isShown;
    if (isShown) {
      const { width, height } = gl.domElement;
      for (const { embers } of worlds.worlds) embers?.setResolution(width, height);
    }
    if (!isOpen) placedState.current = "";
    if (isOpen && placedState.current !== controller.state) assignWindows();
    if (isShown) moveWindows(placements.map(({ window }) => window));

    if (isMoving || isPosing || (isShown && isAnimated)) invalidate();
  });

  return (
    <>
      {/* Dark apart from the studio lights, for the plastic. Glossier things have their own */}
      <hemisphereLight args={["#ffffff", "#9aa3b5", FILL]} />
      <Environment resolution={512} frames={1}>
        {STUDIO.map(({ position, scale, intensity }) => (
          <Lightformer
            key={position.join()}
            form="rect"
            position={position}
            scale={scale}
            intensity={intensity}
            target={[0, 0, 0]}
          />
        ))}
      </Environment>
      {LAMP.map((position) => (
        <spotLight
          key={position.join()}
          castShadow
          position={position}
          intensity={390 / LAMP.length}
          color="#fff4e6"
          angle={0.5}
          penumbra={1}
          shadow-mapSize={[1024, 1024]}
          shadow-camera-near={2}
          shadow-camera-far={16}
          shadow-bias={-0.0006}
          shadow-normalBias={0.02}
          shadow-radius={6}
        />
      ))}

      <group ref={group}>
        {PARTS.map((parts, i) => (
          <instancedMesh
            key={i}
            ref={(mesh) => {
              meshes.current[i] = mesh;
            }}
            args={[geometries[i], [plastic, plastic, plastic, nickel, tile][i], parts.length]}
            receiveShadow
            frustumCulled={false}
          />
        ))}
        {pieces.map(({ shadow }, i) => (
          <instancedMesh
            key={i}
            ref={(mesh) => {
              shadows.current[i] = mesh;
            }}
            args={[shadow, SHADOW_ONLY, PIECE_PARTS[i].length]}
            castShadow
            frustumCulled={false}
          />
        ))}
        <group ref={windows} visible={false}>
          {worlds.worlds.map(({ color, geometry, material }) => (
            <instancedMesh
              key={color}
              args={[geometry, material, WINDOWS_PER_WORLD]}
              frustumCulled={false}
            />
          ))}
          {worlds.worlds.map(
            ({ color, embers }) => embers && <primitive key={color} object={embers.points} />,
          )}
        </group>
        <instancedMesh
          ref={screws}
          args={[screwGeometry, steel, CENTERS.length]}
          castShadow
          receiveShadow
          frustumCulled={false}
        />
        <group ref={core}>
          <instancedMesh
            args={[coreShape.geometry, corePlastic, 1]}
            receiveShadow
            frustumCulled={false}
          />
          <instancedMesh args={[coreShape.shadow, SHADOW_ONLY, 1]} castShadow frustumCulled={false} />
          <instancedMesh
            ref={springs}
            args={[springGeometry, spring, CENTERS.length]}
            customDepthMaterial={SPRING_SHADOW}
            castShadow
            receiveShadow
            frustumCulled={false}
          />
        </group>
      </group>
      <WorldsPass windows={windows} pose={pose} />
    </>
  );
};
