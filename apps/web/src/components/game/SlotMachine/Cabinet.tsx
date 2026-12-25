import {
  AdditiveBlending,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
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

import { CHROME, ENAMEL } from "./materials";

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

const nameplate = new PlaneGeometry(27, 4.2)
  .translate(0, 5.4, 0)
  .applyMatrix4(onSlope(0.13))
  .scale(MM, MM, MM);

const createNameplateTexture = () => {
  const canvas = document.createElement("canvas");
  canvas.width = 1350;
  canvas.height = 210;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#b0060c";
  ctx.font = 'bold 118px "IBM Plex Mono", monospace';
  ctx.letterSpacing = "14px";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineWidth = 7;
  ctx.fillText("TECH STACK", canvas.width / 2 + 7, canvas.height / 2);
  ctx.strokeText("TECH STACK", canvas.width / 2 + 7, canvas.height / 2);
  for (const x of [0, canvas.width - 200]) {
    for (const y of [82, 112]) ctx.fillRect(x, y, 200, 12);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
};

const glass = new CylinderGeometry(6.75, 6.75, 28.2, 48, 1, true, -Math.PI / 3, (Math.PI * 2) / 3)
  .applyMatrix4(
    new Matrix4().makeBasis(
      new Vector3(0, 0, 1),
      new Vector3(1, 0, 0),
      new Vector3(0, -1, 0),
    ),
  )
  .translate(0, -3.81, 0)
  .scale(MM, MM, MM);

const enamel = new MeshPhysicalMaterial(ENAMEL);
const chrome = new MeshPhysicalMaterial(CHROME);
const ivory = new MeshPhysicalMaterial({
  color: "#dccfb2",
  roughness: 0.45,
  clearcoat: 1,
  clearcoatRoughness: 0.12,
});
const print = new MeshPhysicalMaterial({
  map: createNameplateTexture(),
  transparent: true,
  roughness: 0.4,
});
// Only adds reflections, so the reels stay readable
const reflections = new MeshPhysicalMaterial({
  color: "#000000",
  roughness: 0.04,
  transparent: true,
  opacity: 0.22,
  blending: AdditiveBlending,
  depthWrite: false,
  side: DoubleSide,
});

export const Cabinet = () => (
  <>
    <mesh geometry={body} material={enamel} castShadow receiveShadow />
    <mesh geometry={trim} material={chrome} castShadow receiveShadow />
    <mesh geometry={panel} material={ivory} receiveShadow />
    <mesh geometry={nameplate} material={print} receiveShadow />
    <mesh geometry={glass} material={reflections} raycast={() => null} />
  </>
);
