import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  type IUniform,
  Matrix3,
  OneFactor,
  Points,
  ShaderMaterial,
  Vector2,
  type Vector3,
} from "three";

import { random } from "../piece-pose";

/** Glowing specks that fly out through the windows */
export interface Embers {
  color: string;
  /** How far they get blown up the face */
  rise: number;
  sway: number;
  speed: number;
  size: number;
}

const COUNT = 70;

const VERTEX = `
  attribute vec4 seed;
  uniform mat3 basis;
  uniform float rise;
  uniform float sway;
  uniform float speed;
  uniform float size;
  uniform float time;
  uniform float reveal;
  uniform vec2 resolution;
  varying float vFade;

  void main() {
    float age = fract(time * speed * (0.6 + seed.z * 0.8) + seed.w);
    float outward = age * (0.5 + seed.z * 1.6);
    vec2 at = (seed.xy - 0.5) * (2.6 + outward * 0.9);
    at += vec2(
      sin(time * 0.9 + seed.w * 40.0) * sway * age,
      rise * age * age + cos(time * 0.7 + seed.z * 30.0) * sway * 0.5 * age
    );
    vec4 view = modelViewMatrix * vec4(basis * vec3(at, 1.52 + outward), 1.0);
    vFade = sin(age * 3.14159) * reveal * (0.55 + 0.45 * sin(time * (2.0 + seed.x * 4.0) + seed.y * 20.0));
    gl_Position = projectionMatrix * view;
    // Soft edges make them look half the size
    gl_PointSize = size * (0.5 + seed.y) * resolution.y * projectionMatrix[1][1] / -view.z;
  }`;

const FRAGMENT = `
  uniform vec3 color;
  varying float vFade;
  void main() {
    float away = length(gl_PointCoord - 0.5) * 2.0;
    float light = exp(-away * away * 5.0) * 0.55 + smoothstep(0.32, 0.12, away) * 0.9;
    gl_FragColor = vec4(color * light * vFade * smoothstep(1.0, 0.7, away), 1.0);
    #include <colorspace_fragment>
    // Browsers can differ on colours brighter than their opacity allows, so only as see-through as they're dim
    gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 1.0);
    gl_FragColor.a = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
  }`;

export const createEmbers = (
  { color, rise, sway, speed, size }: Embers,
  time: IUniform<number>,
  reveal: IUniform<number>,
) => {
  const basis = new Matrix3();
  const resolution = new Vector2(1, 1);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(COUNT * 3), 3));
  geometry.setAttribute(
    "seed",
    new BufferAttribute(Float32Array.from({ length: COUNT * 4 }, (_, i) => random(i, 31)), 4),
  );
  const material = new ShaderMaterial({
    uniforms: {
      time,
      reveal,
      basis: { value: basis },
      resolution: { value: resolution },
      color: { value: new Color(color) },
      rise: { value: rise },
      sway: { value: sway },
      speed: { value: speed },
      size: { value: size },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    transparent: true,
    depthWrite: false,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  // After the windows
  points.renderOrder = 1;

  return {
    points,
    /** Which way the face they come out of is pointing */
    face(right: Vector3, up: Vector3, normal: Vector3) {
      basis.set(right.x, up.x, normal.x, right.y, up.y, normal.y, right.z, up.z, normal.z);
    },
    setResolution(width: number, height: number) {
      resolution.set(width, height);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
};
