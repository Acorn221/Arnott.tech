import { Environment, Lightformer } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { use, useEffect, useMemo, useRef } from "react";
import {
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  type Group,
  InstancedBufferAttribute,
  type InstancedMesh,
  Matrix4,
  Quaternion,
  Vector2,
  Vector3,
} from "three";

import { applyMove, CUBIES, getStickerIndex, SOLVED, STICKERS, type Vec } from "./cube";
import { CubeController } from "./CubeController";
import { createTileGeometry } from "./geometry";
import { createMaterials, surfacePixels } from "./materials";
import { MAGNET } from "./piece-mesh";
import { MAGNETS, type Part, PIECE_PARTS, pieceGeometries } from "./pieces";
import { shareCube } from "./share-cube";
import { createWorlds, WINDOWS_PER_WORLD } from "./worlds";
import { WINDOW_HEIGHT } from "./worlds/shader";

/** Measured colours of real plastic are duller than you'd think */
const COLORS: Record<string, Color> = {
  R: new Color("#a90d18"),
  O: new Color("#dc3c02"),
  W: new Color("#e6e5e0"),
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

/** How much of the canvas shows once the whole cube does */
const CUBE_IN_VIEW = 0.8;
const MAX_FRAME_SECONDS = 1 / 30;
const WORLDS_DELAY_MS = 300;
/** Drawn with fewer pixels while the worlds take longer than this, as they're a lot of work */
const SLOW_FRAME_SECONDS = 1 / 45;
const SECONDS_TO_JUDGE = 0.5;
const WORLDS_PIXEL_RATIO = { min: 0.75, max: 2 };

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

const AXLES: Vec[] = [
  [0, 0, 0],
  [Math.PI / 2, 0, 0],
  [0, 0, Math.PI / 2],
];

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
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

/**
 * With a mouse, layers turn when dragged, and so does the whole cube from beside it.
 * There's no room beside it on a phone, so two fingers turn the whole cube, or just
 * one while there are worlds to look at. Layers can still be turned then, after a hold.
 */
const usePointer = (controller: CubeController) => {
  const canvas = useThree((state) => state.gl.domElement);

  useEffect(() => {
    const pointers = new Map<number, Vector2>();
    let hold: { start: Vector2; timer: ReturnType<typeof setTimeout> } | null = null;
    const toPointer = (e: { clientX: number; clientY: number }) =>
      new Vector2(e.clientX, e.clientY);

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
        controller.pointerDown(start, performance.now());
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
      const pointer = toPointer(e);
      pointers.set(e.pointerId, pointer);
      canvas.setPointerCapture(e.pointerId);
      stopHold();
      if (isSecond) controller.cancelDrag();
      const isLooking = isSecond || (isTouch && controller.isOpen);
      controller.pointerDown(getMiddle(), e.timeStamp, !isLooking);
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
    // Swiping beside the cube still scrolls the page
    const handleTouchStart = (e: TouchEvent) => {
      if (controller.isLocked) return;
      if ([...e.touches].some((touch) => controller.isOver(toPointer(touch)))) e.preventDefault();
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
  }, [canvas, controller]);
};

export const CubeScene = ({ onSolve }: { onSolve: () => void }) => {
  const group = useRef<Group>(null);
  const meshes = useRef<(InstancedMesh | null)[]>([]);
  const drawnState = useRef("");
  const windows = useRef<Group>(null);
  /** Which stickers each world is behind */
  const members = useRef<number[][]>([]);
  const placedState = useRef("");
  const areWorldsReady = useRef(false);
  const wasOpen = useRef(false);
  const pace = useRef({ frames: 0, seconds: 0 });
  const isRunning = useRef(false);

  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const canvas = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const setDpr = useThree((state) => state.setDpr);
  const fullDpr = useThree((state) => state.viewport.initialDpr);

  const surface = use(surfacePixels);
  const { tile, plastic, magnet } = useMemo(() => createMaterials(surface), [surface]);
  const pieces = use(pieceGeometries);
  const geometries = useMemo(() => {
    const tileGeometry = createTileGeometry();
    addWear(tileGeometry, TILES.length, 4);
    for (const [i, geometry] of pieces.entries()) {
      const { length } = PIECE_PARTS[i];
      addWear(geometry, length, 6 + i);
      geometry.setAttribute(
        "openness",
        new InstancedBufferAttribute(new Float32Array(length * 3), 3),
      );
    }
    return [
      ...pieces,
      new CylinderGeometry(MAGNET.radius, MAGNET.radius, 0.05, 24),
      tileGeometry,
    ];
  }, [pieces]);
  const controller = useMemo(
    () =>
      new CubeController(SOLVED, camera, () =>
        canvas.getBoundingClientRect(),
      ),
    [camera, canvas],
  );

  usePointer(controller);

  const worlds = useMemo(createWorlds, []);
  useEffect(() => {
    // Slow to compile, so let the cube appear first and open them once they're ready
    let compiled: Promise<unknown> = Promise.resolve();
    const timer = setTimeout(() => {
      if (!windows.current) return;
      compiled = gl.compileAsync(windows.current, camera, scene).then(() => {
        areWorldsReady.current = true;
        invalidate();
      });
    }, WORLDS_DELAY_MS);
    return () => {
      clearTimeout(timer);
      areWorldsReady.current = false;
      void compiled.finally(() => worlds.dispose());
    };
  }, [worlds, gl, camera, scene, invalidate]);

  useEffect(() => {
    controller.onSolve = onSolve;
    return () => {
      controller.onSolve = null;
    };
  }, [controller, onSolve]);

  useEffect(() => {
    controller.onChange = () => invalidate();
    if (import.meta.env.DEV) window.__cube__ = controller;

    const isAnimated = canAnimate();
    if (isAnimated) controller.takeApart();

    let isVisible = false;
    const share = () => {
      if (!PRACTICE_STATE) return shareCube(controller);
      controller.setState(PRACTICE_STATE);
      return () => undefined;
    };
    const unshare = share();

    const observer = new IntersectionObserver(
      ([{ isIntersecting, intersectionRatio }]) => {
        if (!isVisible && intersectionRatio >= CUBE_IN_VIEW) {
          isVisible = true;
          controller.setVisible(true, isAnimated);
          if (isAnimated) controller.spin(5, 0);
        } else if (isVisible && !isIntersecting) {
          isVisible = false;
          controller.setVisible(false, isAnimated);
          if (isAnimated) controller.takeApart();
        }
      },
      { threshold: [0, CUBE_IN_VIEW] },
    );
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      unshare();
      controller.onChange = null;
    };
  }, [canvas, controller, invalidate]);

  /** Returns to full detail once the worlds close */
  const adjustDetail = (delta: number, isShown: boolean, dpr: number) => {
    if (!isShown) {
      pace.current = { frames: 0, seconds: 0 };
      if (dpr !== fullDpr) setDpr(fullDpr);
      return;
    }
    const { min, max } = WORLDS_PIXEL_RATIO;
    if (dpr > max) {
      setDpr(max);
      return;
    }
    // Nothing needed drawing since the last frame, so the gap wasn't from slowness
    if (!isRunning.current) return;
    pace.current.frames++;
    pace.current.seconds += delta;
    const { frames, seconds } = pace.current;
    // One long pause says nothing about how fast it draws
    if (frames < 4 || seconds < SECONDS_TO_JUDGE) return;
    pace.current = { frames: 0, seconds: 0 };
    const pixels = SLOW_FRAME_SECONDS / (seconds / frames);
    if (pixels < 1 && dpr > min) {
      setDpr(Math.max(dpr * Math.min(Math.sqrt(pixels), 0.9), min));
    }
  };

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
      worlds.worlds[which].place(members.current[which].length, sticker, right);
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

  useFrame(({ viewport }, delta) => {
    if (!group.current) return;
    const seconds = Math.min(delta, MAX_FRAME_SECONDS);
    const isMoving = controller.step(seconds);

    // Lets the last turn click home before opening
    const isOpen =
      controller.isOpen && areWorldsReady.current && (wasOpen.current || !controller.turning);
    wasOpen.current = isOpen;
    const isAnimated = canAnimate();
    const { isShown, isCovered } = worlds.step(seconds, isOpen, isAnimated);
    adjustDetail(delta, isShown, viewport.dpr);

    group.current.quaternion
      .setFromAxisAngle(AXES[controller.leanAxis], controller.lean)
      .premultiply(controller.orientation);

    group.current.visible = controller.hasState;
    group.current.position.y = controller.lift;
    group.current.scale.setScalar(controller.scale);

    const placements = controller.pieces.map(({ position, axes }, i) => {
      const [x, y, z] = axes.map((axis) => new Vector3(...axis));
      const own = new Matrix4().makeBasis(x, y, z);
      const moved = new Matrix4();
      const spread = controller.getSpread(position);
      if (spread > 0) moved.premultiply(getApart(position, spread));
      const turn = controller.getTurn(position);
      if (turn) {
        moved.premultiply(new Matrix4().makeRotationAxis(AXES[turn.axis], turn.angle));
      }
      // Not loose like the pieces are, or the view wouldn't line up
      const window = moved.multiply(own);
      // Straight while covered, so none of them poke through the windows
      const matrix = window.clone();
      if (!isCovered) matrix.multiply(LOOSENESS[i]);
      return { own, window, matrix, openness: controller.getOpenness(position) };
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
      if (mesh) mesh.visible = !isCovered || (i !== TILE_MESH && controller.turning !== null);
    }
    if (windows.current) windows.current.visible = isShown;
    if (isShown) {
      const { width, height } = gl.domElement;
      for (const { embers } of worlds.worlds) embers?.setResolution(width, height);
    }
    if (!isOpen) placedState.current = "";
    if (isOpen && placedState.current !== controller.state) assignWindows();
    if (isShown) moveWindows(placements.map(({ window }) => window));

    isRunning.current = isMoving || (isShown && isAnimated);
    if (isRunning.current) invalidate();
  });

  return (
    <>
      {/* Dark apart from the studio lights, so the gloss has something to reflect */}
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
            args={[geometries[i], [plastic, plastic, plastic, magnet, tile][i], parts.length]}
            castShadow
            receiveShadow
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
        {AXLES.map((rotation) => (
          <mesh key={rotation.join()} rotation={rotation} material={magnet}>
            <cylinderGeometry args={[0.1, 0.1, 2.5, 24]} />
          </mesh>
        ))}
        <mesh castShadow receiveShadow>
          <sphereGeometry args={[0.6, 32, 32]} />
          <meshStandardMaterial color="#1a1b1f" roughness={0.5} />
        </mesh>
      </group>

    </>
  );
};
