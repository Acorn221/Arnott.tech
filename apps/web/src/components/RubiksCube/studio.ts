import {
  Color,
  DoubleSide,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  Vector3,
  type WebGLRenderer,
} from "three";

interface Light {
  /** Degrees right of the camera, and up from level, as seen from the cube */
  at: [number, number];
  /** Also in degrees */
  size: [number, number];
  tilt?: number;
  intensity: number;
}

/**
 * Only for glossy things to reflect. A sticker is nearly flat, so it only ever reflects a
 * small patch of the room, and the lights have to be close enough together that there's
 * usually an edge of one in it.
 */
const LIGHTS: Light[] = [
  // Behind the camera, for sides that face it. Brighter, as gloss reflects less head on
  { at: [-68, 22], size: [6, 62], tilt: 8, intensity: 5.5 },
  { at: [-51, 24], size: [3, 66], tilt: 10, intensity: 5 },
  { at: [-35, 22], size: [7, 60], tilt: 12, intensity: 5.5 },
  { at: [-17, 24], size: [3, 50], tilt: 12, intensity: 5 },
  { at: [4, 30], size: [5, 44], tilt: 12, intensity: 5 },
  { at: [21, 20], size: [3, 56], tilt: 12, intensity: 5 },
  { at: [37, 20], size: [7, 60], tilt: 12, intensity: 5.5 },
  { at: [54, 24], size: [3, 66], tilt: 10, intensity: 5 },
  { at: [70, 20], size: [6, 62], tilt: 8, intensity: 5.5 },
  // Overhead
  { at: [-30, 72], size: [34, 5], intensity: 4.5 },
  { at: [150, 70], size: [40, 6], intensity: 3 },
  // Further round, for sides seen at an angle
  { at: [-88, 10], size: [4, 70], intensity: 3.6 },
  { at: [-107, 14], size: [7, 60], intensity: 2.8 },
  { at: [-128, 24], size: [4, 60], intensity: 2.4 },
  { at: [-149, 34], size: [6, 60], intensity: 2.2 },
  { at: [90, 10], size: [4, 70], intensity: 3.6 },
  { at: [109, 14], size: [7, 60], intensity: 2.8 },
  { at: [130, 24], size: [4, 60], intensity: 2.4 },
  { at: [151, 34], size: [6, 60], intensity: 2.2 },
  { at: [178, 40], size: [8, 44], intensity: 2 },
  // Off a table
  { at: [-38, -34], size: [30, 5], tilt: -6, intensity: 2.6 },
  { at: [32, -48], size: [36, 5], tilt: 6, intensity: 2.6 },
  { at: [-110, -34], size: [30, 5], intensity: 1.6 },
  { at: [112, -34], size: [30, 5], intensity: 1.6 },
];

const DISTANCE = 10;
/** The rest of the room, so metal isn't black between the lights */
const ROOM = new Color(0.09, 0.092, 0.1);

const toSize = (degrees: number) => 2 * DISTANCE * Math.tan(MathUtils.degToRad(degrees / 2));

export const createStudio = (gl: WebGLRenderer) => {
  const scene = new Scene();
  scene.background = ROOM;
  const geometry = new PlaneGeometry();
  const panels = LIGHTS.map(({ at: [right, up], size: [width, height], tilt = 0, intensity }) => {
    const material = new MeshBasicMaterial({ side: DoubleSide });
    material.color.setScalar(intensity);
    const panel = new Mesh(geometry, material);
    panel.position.copy(
      new Vector3().setFromSphericalCoords(DISTANCE, MathUtils.degToRad(90 - up), MathUtils.degToRad(right)),
    );
    panel.lookAt(0, 0, 0);
    panel.rotateZ(MathUtils.degToRad(tilt));
    panel.scale.set(toSize(width), toSize(height), 1);
    return panel;
  });
  scene.add(...panels);

  const generator = new PMREMGenerator(gl);
  const target = generator.fromScene(scene, 0, 0.1, 50, { size: 512 });
  generator.dispose();
  geometry.dispose();
  for (const { material } of panels) material.dispose();
  return target;
};
