import { useEffect, useMemo } from "react";
import {
  CanvasTexture,
  ExtrudeGeometry,
  Matrix4,
  MeshPhysicalMaterial,
  PlaneGeometry,
  Shape,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import type { Technology } from "./config/technologies";
import { CHROME, ENAMEL } from "./materials";
import { useSlotMachine } from "./SlotMachineContext";

// Same axes as the model, in millimetres: x is right, -y is towards you, z is up
const MM = 0.001;
const HALF_WIDTH = 16.5;
const BEVEL = 0.8;

const roundedShape = (corners: [number, number][], radius: number) => {
  const points = corners.map(([x, y]) => new Vector2(x, y));
  const shape = new Shape();
  points.forEach((corner, i) => {
    const towards = (other: Vector2) =>
      corner.clone().add(other.clone().sub(corner).setLength(radius));
    const start = towards(points[(i + points.length - 1) % points.length]);
    const end = towards(points[(i + 1) % points.length]);
    if (i === 0) shape.moveTo(start.x, start.y);
    else shape.lineTo(start.x, start.y);
    shape.quadraticCurveTo(corner.x, corner.y, end.x, end.y);
  });
  shape.closePath();
  return shape;
};

const extrude = (shape: Shape, depth: number, bevel: number) =>
  toCreasedNormals(
    new ExtrudeGeometry(shape, {
      depth: depth - bevel * 2,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelOffset: -bevel,
      bevelSegments: 6,
      curveSegments: 10,
    }).translate(0, 0, bevel),
    0.7,
  );

/** The side of the cabinet, as [distance towards you, height] */
const PROFILE: [number, number][] = [
  [-6.3, -24.1],
  [-6.3, 9.1],
  [6.2, 9.1],
  [6.2, -9.2],
  [19.5, -24.1],
];

const body = extrude(roundedShape(PROFILE, 1.4), HALF_WIDTH * 2, BEVEL)
  .applyMatrix4(
    new Matrix4().makeBasis(
      new Vector3(0, -1, 0),
      new Vector3(0, 0, 1),
      new Vector3(-1, 0, 0),
    ),
  )
  .translate(HALF_WIDTH, 0, 0)
  .scale(MM, MM, MM);

/** Flat on the sloped front, that far off it */
const onSlope = (lift: number) => {
  const up = new Vector3(0, 13.3, 14.9).normalize();
  const right = new Vector3(1, 0, 0);
  const outward = right.clone().cross(up);
  const middle = new Vector3(0, -12.85, -16.65).addScaledVector(outward, lift);
  return new Matrix4().makeBasis(right, up, outward).setPosition(middle);
};

const createPanel = (width: number, height: number, lift: number, depth: number) => {
  const [x, y] = [width / 2, height / 2];
  return extrude(
    roundedShape([[-x, -y], [x, -y], [x, y], [-x, y]], 1.3),
    depth,
    0.12,
  )
    .applyMatrix4(onSlope(lift))
    .scale(MM, MM, MM);
};

const trim = createPanel(30.4, 17.4, -0.55, 0.62);
const panel = createPanel(29.6, 16.6, -0.55, 0.66);

const nameplate = new PlaneGeometry(29, 4.4)
  .translate(0, 5.5, 0)
  .applyMatrix4(onSlope(0.13))
  .scale(MM, MM, MM);

/** Pixels per millimetre */
const PRINT_SCALE = 50;
const REEL_SPACING = 9.8;

const getRatingColors = (score: number) => {
  if (score >= 80) return { background: "#15803d", text: "#ffffff" };
  if (score >= 60) return { background: "#facc15", text: "#1c1917" };
  if (score >= 40) return { background: "#f97316", text: "#1c1917" };
  return { background: "#dc2626", text: "#ffffff" };
};

const drawTitle = (ctx: CanvasRenderingContext2D) => {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = "#b0060c";
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineWidth = 7;
  ctx.font = 'bold 118px "IBM Plex Mono", monospace';
  ctx.letterSpacing = "14px";
  ctx.fillText("TECH STACK", width / 2 + 7, height / 2);
  ctx.strokeText("TECH STACK", width / 2 + 7, height / 2);
  for (const x of [50, width - 250]) {
    for (const y of [92, 122]) ctx.fillRect(x, y, 200, 12);
  }
};

/** What each reel landed on, coloured by how good it is */
const drawPicks = (ctx: CanvasRenderingContext2D, picks: Technology[]) => {
  const { width, height } = ctx.canvas;
  const labelWidth = 9.2 * PRINT_SCALE;
  ctx.font = "bold 120px Arial, sans-serif";
  picks.forEach((tech, i) => {
    const x = width / 2 + (i - 1) * REEL_SPACING * PRINT_SCALE;
    const { background, text } = getRatingColors(tech.baseScore);
    ctx.fillStyle = background;
    ctx.beginPath();
    ctx.roundRect(x - labelWidth / 2, 12, labelWidth, height - 24, 36);
    ctx.fill();
    ctx.fillStyle = text;
    ctx.fillText(tech.shortName, x, height / 2 + 6, labelWidth - 40);
  });
};

const Nameplate = () => {
  const { lastResult } = useSlotMachine();
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 29 * PRINT_SCALE;
    canvas.height = 4.4 * PRINT_SCALE;
    const ctx = canvas.getContext("2d")!;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (lastResult) {
      drawPicks(ctx, [lastResult.backend, lastResult.frontend, lastResult.database]);
    } else {
      drawTitle(ctx);
    }
    const result = new CanvasTexture(canvas);
    result.colorSpace = SRGBColorSpace;
    result.anisotropy = 16;
    return result;
  }, [lastResult]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <mesh geometry={nameplate}>
      <meshBasicMaterial map={texture} transparent toneMapped={false} />
    </mesh>
  );
};

const enamel = new MeshPhysicalMaterial(ENAMEL);
const chrome = new MeshPhysicalMaterial(CHROME);
const ivory = new MeshPhysicalMaterial({
  color: "#dccfb2",
  roughness: 0.45,
  clearcoat: 1,
  clearcoatRoughness: 0.12,
});
export const Cabinet = () => (
  <>
    <mesh geometry={body} material={enamel} castShadow receiveShadow />
    <mesh geometry={trim} material={chrome} castShadow receiveShadow />
    <mesh geometry={panel} material={ivory} receiveShadow />
    <Nameplate />
  </>
);
