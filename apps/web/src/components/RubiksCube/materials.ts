import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshPhysicalMaterial,
  RepeatWrapping,
  type WebGLProgramParametersWithUniforms,
} from "three";

import { TILE_CORNER, TILE_HALF } from "./geometry";

const SIZE = 1024;
const STRAIGHT = (TILE_HALF - TILE_CORNER).toFixed(4);
const CORNER = TILE_CORNER.toFixed(4);

const createRandom = () => {
  let seed = 7;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
};

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Smooth noise that repeats, from several sizes of random grid */
const createNoise = (random: () => number, cells: number[], falloff: number) => {
  const noise = new Float32Array(SIZE * SIZE);
  let weight = 1;
  let total = 0;
  for (const count of cells) {
    const grid = Float32Array.from({ length: count * count }, random);
    const at = Array.from({ length: SIZE }, (_, i) => {
      const x = (i / SIZE) * count;
      const cell = Math.floor(x);
      return { a: cell, b: (cell + 1) % count, t: smooth(x - cell) };
    });
    for (let y = 0; y < SIZE; y++) {
      const v = at[y];
      for (let x = 0; x < SIZE; x++) {
        const u = at[x];
        const top = grid[v.a * count + u.a] * (1 - u.t) + grid[v.a * count + u.b] * u.t;
        const low = grid[v.b * count + u.a] * (1 - u.t) + grid[v.b * count + u.b] * u.t;
        noise[y * SIZE + x] += (top * (1 - v.t) + low * v.t) * weight;
      }
    }
    total += weight;
    weight *= falloff;
  }
  return noise.map((n) => n / total);
};

/** Fine curved scratches, mostly faint */
const createScratches = (random: () => number) => {
  const scratches = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < 520; i++) {
    let x = random() * SIZE;
    let y = random() * SIZE;
    let angle = random() * Math.PI * 2;
    const length = 12 + random() ** 3 * 260;
    const bend = (random() - 0.5) * 0.012;
    const depth = 0.12 + random() ** 4 * 0.88;
    for (let step = 0; step < length; step++) {
      const fade = Math.sin((step / length) * Math.PI) ** 0.5;
      const index = (Math.floor(y) & (SIZE - 1)) * SIZE + (Math.floor(x) & (SIZE - 1));
      scratches[index] = Math.max(scratches[index], depth * fade);
      x += Math.cos(angle);
      y += Math.sin(angle);
      angle += bend;
    }
  }
  return scratches;
};

/**
 * Red and green: slope of the surface, from moulding ripples and scratches.
 * Blue: greasy smudges. Alpha: scratches.
 */
const createSurfaceTexture = () => {
  const random = createRandom();
  const ripples = createNoise(random, [7, 17, 41], 0.4);
  const grain = createNoise(random, [256, 512], 0.7);
  const smudges = createNoise(random, [5, 11, 29, 83], 0.6);
  const scratches = createScratches(random);
  const height = ripples.map((n, i) => n * 3.4 + grain[i] * 0.11 - scratches[i] * 0.6);

  const data = new Uint8Array(SIZE * SIZE * 4);
  const mask = SIZE - 1;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const dx = height[y * SIZE + ((x + 1) & mask)] - height[y * SIZE + ((x - 1) & mask)];
      const dy = height[((y + 1) & mask) * SIZE + x] - height[((y - 1) & mask) * SIZE + x];
      data[i * 4] = Math.min(Math.max(128 + dx * 127, 0), 255);
      data[i * 4 + 1] = Math.min(Math.max(128 + dy * 127, 0), 255);
      data[i * 4 + 2] = Math.min(Math.max((smudges[i] - 0.25) * 510, 0), 255);
      data[i * 4 + 3] = scratches[i] * 255;
    }
  }
  const texture = new DataTexture(data, SIZE, SIZE);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
};

const inject = (
  shader: WebGLProgramParametersWithUniforms,
  stage: "vertexShader" | "fragmentShader",
  after: string,
  code: string,
) => {
  const include = `#include <${after}>`;
  shader[stage] = shader[stage].replace(include, `${include}\n${code}`);
};

/** Shared by both: the piece's own axes, so details stay put as it moves */
const VERTEX_COMMON = `
  varying vec3 vLocal;
  varying vec3 vLocalNormal;
  varying vec3 vAxisX;
  varying vec3 vAxisY;
  varying vec3 vAxisZ;`;
const VERTEX_MAIN = `
  vLocal = position;
  vLocalNormal = normal;
  mat3 toView = mat3(viewMatrix) * mat3(modelMatrix) * mat3(instanceMatrix);
  vAxisX = normalize(toView[0]);
  vAxisY = normalize(toView[1]);
  vAxisZ = normalize(toView[2]);`;
const FRAGMENT_COMMON = `
  uniform sampler2D surfaceMap;
  varying vec3 vLocal;
  varying vec3 vLocalNormal;
  varying vec3 vAxisX;
  varying vec3 vAxisY;
  varying vec3 vAxisZ;
  float grainNoise(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  }`;
/** Light doesn't reach into gaps, whether it's from a lamp or the room */
const OCCLUDE = `
  reflectedLight.indirectDiffuse *= occlusion;
  reflectedLight.directDiffuse *= mix(1.0, occlusion, 0.55);
  reflectedLight.indirectSpecular *= occlusion * occlusion;
  reflectedLight.directSpecular *= occlusion;`;
/** The slight noise of a camera sensor */
const GRAIN = "gl_FragColor.rgb += grainNoise(gl_FragCoord.xy) * 0.014 * gl_FragColor.a;";

export const createMaterials = () => {
  const surfaceMap = { value: createSurfaceTexture() };

  const tile = new MeshPhysicalMaterial({
    roughness: 0.6,
    specularIntensity: 0.25,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  tile.onBeforeCompile = (shader) => {
    shader.uniforms.surfaceMap = surfaceMap;
    inject(shader, "vertexShader", "common", `attribute vec2 wearOffset;\nvarying vec2 vWear;${VERTEX_COMMON}`);
    inject(shader, "vertexShader", "begin_vertex", `${VERTEX_MAIN}\nvWear = position.xy * 0.4 + wearOffset;`);
    inject(shader, "fragmentShader", "common", `varying vec2 vWear;${FRAGMENT_COMMON}`);
    inject(shader, "fragmentShader", "color_fragment", `
      vec4 surfaceDetail = texture2D(surfaceMap, vWear);
      float smudge = surfaceDetail.b;
      float scratch = surfaceDetail.a;
      vec2 fromCorner = max(abs(vLocal.xy) - ${STRAIGHT}, 0.0);
      float toEdge = ${CORNER} - length(fromCorner);
      float rim = 1.0 - smoothstep(0.0, 0.012, toEdge);
      float occlusion = smoothstep(-0.002, 0.008, vLocal.z) * 0.6 + 0.4;
      // Some have faded more than others
      float age = fract(sin(dot(vWear - vLocal.xy * 0.4, vec2(127.1, 311.7))) * 43.7585);
      float luma = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(luma), age * 0.05);
      diffuseColor.rgb *= 0.88 + age * 0.16 - 0.1 * smudge;
      diffuseColor.rgb *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.03, toEdge)) * smudge;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.8 + 0.1, scratch * 0.35);`);
    inject(shader, "fragmentShader", "roughnessmap_fragment", `
      roughnessFactor = clamp(roughnessFactor + smudge * smudge * 0.2 + scratch * 0.2 + rim * 0.06 + (age - 0.5) * 0.12, 0.05, 1.0);`);
    inject(shader, "fragmentShader", "normal_fragment_maps", `
      vec2 slope = (surfaceDetail.rg - 0.502) * 2.0;
      vec2 bow = (vec2(age, fract(age * 7.3)) - 0.5) * 0.05 + vLocal.xy * (fract(age * 13.1) - 0.35) * 0.12;
      normal = normalize(normal - (vAxisX * slope.x + vAxisY * slope.y) * 0.17 + vAxisX * bow.x + vAxisY * bow.y);`);
    inject(shader, "fragmentShader", "clearcoat_normal_fragment_begin", "clearcoatNormal = normal;");
    inject(shader, "fragmentShader", "lights_physical_fragment", `
      material.clearcoatRoughness = clamp(material.clearcoatRoughness + smudge * smudge * 0.1 + scratch * 0.2 + age * 0.06, 0.04, 1.0);`);
    inject(shader, "fragmentShader", "aomap_fragment", `${OCCLUDE}
      clearcoatSpecularIndirect *= occlusion;`);
    inject(shader, "fragmentShader", "dithering_fragment", GRAIN);
  };

  const plastic = new MeshPhysicalMaterial({
    color: "#111214",
    roughness: 0.68,
    specularIntensity: 0.55,
  });
  plastic.onBeforeCompile = (shader) => {
    shader.uniforms.surfaceMap = surfaceMap;
    inject(shader, "vertexShader", "common", `
      attribute vec2 surface;
      attribute vec3 openness;
      attribute vec2 wearOffset;
      varying vec2 vSurface;
      varying vec3 vOpenness;
      varying vec2 vWear;${VERTEX_COMMON}`);
    inject(shader, "vertexShader", "begin_vertex", `${VERTEX_MAIN}
      vSurface = surface;
      vOpenness = openness;
      vWear = wearOffset;`);
    inject(shader, "fragmentShader", "common", `
      varying vec2 vSurface;
      varying vec3 vOpenness;
      varying vec2 vWear;${FRAGMENT_COMMON}
      /** How close a point on an outer face is to the tile stuck on it */
      float tileShade(vec2 p, vec2 center) {
        vec2 q = abs(p - center) - ${STRAIGHT};
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - ${CORNER};
        return exp(-max(d, 0.0) * 110.0);
      }`);
    inject(shader, "fragmentShader", "color_fragment", `
      vec3 facing = abs(vLocalNormal);
      vec2 flatUv = facing.x > max(facing.y, facing.z) ? vLocal.yz : facing.y > facing.z ? vLocal.zx : vLocal.xy;
      vec4 surfaceDetail = texture2D(surfaceMap, flatUv * 0.55 + vWear);
      float smudge = surfaceDetail.b;
      float scratch = surfaceDetail.a;
      float edge = smoothstep(0.25, 0.8, vSurface.g);

      vec3 center = step(0.5, vLocal);
      vec3 outer = step(1.46, vLocal);
      float shade = max(
        outer.x * tileShade(vLocal.yz, center.yz),
        max(outer.y * tileShade(vLocal.xz, center.xz), outer.z * tileShade(vLocal.xy, center.xy))
      );
      float depth = 1.4925 - max(vLocal.x, max(vLocal.y, vLocal.z));
      vec3 wall = facing * facing;
      float isOpen = clamp(dot(wall, vOpenness), 0.0, 1.0);
      float inGap = mix(exp(-max(depth, 0.0) * 11.0), 1.0, isOpen);
      float occlusion = clamp(vSurface.r, 0.0, 1.0) * inGap * (1.0 - shade * 0.6);

      diffuseColor.rgb *= 0.85 + 0.4 * smudge;
      diffuseColor.rgb += edge * 0.02 * smudge + scratch * 0.035;`);
    inject(shader, "fragmentShader", "roughnessmap_fragment", `
      roughnessFactor = clamp(roughnessFactor + smudge * 0.12 - edge * 0.08 + scratch * 0.1, 0.1, 1.0);`);
    inject(shader, "fragmentShader", "normal_fragment_maps", `
      vec2 slope = (surfaceDetail.rg - 0.502) * 2.0;
      vec3 along = facing.x > max(facing.y, facing.z)
        ? vAxisY * slope.x + vAxisZ * slope.y
        : facing.y > facing.z ? vAxisZ * slope.x + vAxisX * slope.y : vAxisX * slope.x + vAxisY * slope.y;
      normal = normalize(normal - along * 0.4);`);
    inject(shader, "fragmentShader", "aomap_fragment", OCCLUDE);
    inject(shader, "fragmentShader", "dithering_fragment", GRAIN);
  };

  const magnet = new MeshPhysicalMaterial({
    color: "#b9bcc2",
    metalness: 1,
    roughness: 0.3,
  });
  return { tile, plastic, magnet };
};
