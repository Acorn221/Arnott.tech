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
import { createMaterials } from "./materials";
import { MAGNET } from "./piece-mesh";
import { MAGNETS, type Part, PIECE_PARTS, pieceGeometries } from "./pieces";
import { shareCube } from "./share-cube";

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

/** In development, ?solve gives you your own cube, one turn from solved */
const isPractice = import.meta.env.DEV && window.location.search === "?solve";

const AXES = [
  new Vector3(1, 0, 0),
  new Vector3(0, 1, 0),
  new Vector3(0, 0, 1),
];

const usePointer = (controller: CubeController) => {
  const canvas = useThree((state) => state.gl.domElement);

  useEffect(() => {
    let pointerId: number | null = null;
    const toPointer = (e: { clientX: number; clientY: number }) =>
      new Vector2(e.clientX, e.clientY);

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
      if (pointerId !== null || e.button !== 0 || controller.isLocked) return;
      pointerId = e.pointerId;
      canvas.setPointerCapture(e.pointerId);
      controller.pointerDown(toPointer(e), e.timeStamp);
      setCursor(e);
    };
    const handleMove = (e: PointerEvent) => {
      if (e.pointerId === pointerId) {
        controller.pointerMove(toPointer(e), e.timeStamp);
      }
      setCursor(e);
    };
    const handleUp = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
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
      if (controller.isOver(toPointer(e.touches[0]))) e.preventDefault();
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

export const CubeScene = () => {
  const group = useRef<Group>(null);
  const meshes = useRef<(InstancedMesh | null)[]>([]);
  const drawnState = useRef("");

  const camera = useThree((state) => state.camera);
  const canvas = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);

  const { tile, plastic, magnet } = useMemo(createMaterials, []);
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

  useEffect(() => {
    controller.onChange = () => invalidate();
    if (import.meta.env.DEV) window.__cube__ = controller;

    const canAnimate = !window.matchMedia("(prefers-reduced-motion: reduce)")
      .matches;
    if (canAnimate) controller.takeApart();

    let isVisible = false;
    const share = () => {
      if (!isPractice) return shareCube(controller);
      controller.setState(applyMove(SOLVED, { axis: 1, layer: 1, turns: 1 }));
      return () => undefined;
    };
    const unshare = share();

    const observer = new IntersectionObserver(
      ([{ isIntersecting, intersectionRatio }]) => {
        if (!isVisible && intersectionRatio >= CUBE_IN_VIEW) {
          isVisible = true;
          controller.setVisible(true, canAnimate);
          if (canAnimate) controller.spin(5, 0);
        } else if (isVisible && !isIntersecting) {
          isVisible = false;
          controller.setVisible(false, canAnimate);
          if (canAnimate) controller.takeApart();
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

  useFrame((_, delta) => {
    if (!group.current) return;
    const isMoving = controller.step(Math.min(delta, MAX_FRAME_SECONDS));

    group.current.quaternion
      .setFromAxisAngle(AXES[controller.leanAxis], controller.lean)
      .premultiply(controller.orientation);

    group.current.visible = controller.hasState;
    group.current.position.y = controller.lift;
    group.current.scale.setScalar(controller.scale);

    const placements = controller.pieces.map(({ position, axes }, i) => {
      const [x, y, z] = axes.map((axis) => new Vector3(...axis));
      const own = new Matrix4().makeBasis(x, y, z);
      const matrix = own.clone().multiply(LOOSENESS[i]);
      const spread = controller.getSpread(position);
      if (spread > 0) matrix.premultiply(getApart(position, spread));
      const turn = controller.getTurn(position);
      if (turn) {
        matrix.premultiply(new Matrix4().makeRotationAxis(AXES[turn.axis], turn.angle));
      }
      return { own, matrix, openness: controller.getOpenness(position) };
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

    if (isMoving) invalidate();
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
