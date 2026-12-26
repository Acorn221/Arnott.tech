import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshPhysicalMaterial,
  RepeatWrapping,
  type WebGLProgramParametersWithUniforms,
} from "three";

import { TILE_CORNER, TILE_HALF } from "./geometry";
import { SIZE } from "./surface";

const STRAIGHT = (TILE_HALF - TILE_CORNER).toFixed(4);
const CORNER = TILE_CORNER.toFixed(4);

/** Detailed enough to stutter, so it's worked out in a worker */
export const surfacePixels = new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
  const worker = new Worker(new URL("./surface.worker.ts", import.meta.url), {
    type: "module",
  });
  worker.onerror = () => {
    reject(new Error("Failed to create the cube's surface"));
    worker.terminate();
  };
  worker.onmessage = ({ data }: MessageEvent<Uint8Array<ArrayBuffer>>) => {
    resolve(data);
    worker.terminate();
  };
});

const createSurfaceTexture = (pixels: Uint8Array<ArrayBuffer>) => {
  const texture = new DataTexture(pixels, SIZE, SIZE);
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
/** Covers every side with the same picture, blended where they meet so there's no hard line */
const coverSides = (scale: number, offset: string) => `
  vec3 facing = abs(vLocalNormal);
  vec2 flatUv = facing.x > max(facing.y, facing.z) ? vLocal.yz : facing.y > facing.z ? vLocal.zx : vLocal.xy;
  vec3 sides = pow(facing, vec3(5.0));
  sides /= sides.x + sides.y + sides.z;
  vec4 onX = texture2D(surfaceMap, vLocal.yz * ${scale.toFixed(2)} + ${offset});
  vec4 onY = texture2D(surfaceMap, vLocal.zx * ${scale.toFixed(2)} + ${offset});
  vec4 onZ = texture2D(surfaceMap, vLocal.xy * ${scale.toFixed(2)} + ${offset});
  vec4 surfaceDetail = onX * sides.x + onY * sides.y + onZ * sides.z;`;
/** Its slopes, turned to lie along each side */
const ALONG = `
  vec3 along = sides.x * (vAxisY * (onX.r - 0.502) + vAxisZ * (onX.g - 0.502))
    + sides.y * (vAxisZ * (onY.r - 0.502) + vAxisX * (onY.g - 0.502))
    + sides.z * (vAxisX * (onZ.r - 0.502) + vAxisY * (onZ.g - 0.502));
  along *= 2.0;`;
/** The slight noise of a camera sensor */
const GRAIN = "gl_FragColor.rgb += grainNoise(gl_FragCoord.xy) * 0.014 * gl_FragColor.a;";

export const createMaterials = (surface: Uint8Array<ArrayBuffer>) => {
  const surfaceMap = { value: createSurfaceTexture(surface) };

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
      ${coverSides(0.55, "vWear")}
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
      diffuseColor.rgb += edge * 0.02 * smudge + scratch * 0.035;

      // Years of turning: rubbed in rings around the axis, with dust where nothing rubs
      float inside = smoothstep(0.03, 0.12, depth);
      vec2 ring = vec2(length(flatUv) * 1.9, atan(flatUv.y, flatUv.x) * 0.035);
      vec4 rings = texture2D(surfaceMap, ring + vWear);
      float touching = smoothstep(0.35, 0.9, vSurface.r) * smoothstep(0.75, 0.97, max(facing.x, max(facing.y, facing.z)));
      float rubbed = inside * touching * smoothstep(0.35, 0.95, rings.b * 0.75 + rings.a * 0.6);
      float dusty = inside * smoothstep(0.25, 0.95, (1.0 - vSurface.r) * 0.75 + smudge * 0.45);
      // Lube that's been pushed around until it's patchy
      float greasy = inside * smoothstep(0.5, 0.72, surfaceDetail.b * 0.4 + texture2D(surfaceMap, (vLocal.xy + vLocal.zz) * 0.17 + vWear.yx).b * 0.6) * (1.0 - dusty);
      diffuseColor.rgb += rubbed * vec3(0.05, 0.05, 0.052) + inside * edge * 0.05;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.104, 0.089), dusty * 0.5);`);
    inject(shader, "fragmentShader", "roughnessmap_fragment", `
      roughnessFactor = clamp(roughnessFactor + smudge * 0.12 - edge * 0.08 + scratch * 0.1, 0.1, 1.0);
      roughnessFactor = clamp(roughnessFactor - rubbed * 0.2 - greasy * 0.36 + dusty * 0.3, 0.16, 1.0);`);
    inject(shader, "fragmentShader", "normal_fragment_maps", `
      ${ALONG}
      normal = normalize(normal - along * 0.4);`);
    inject(shader, "fragmentShader", "aomap_fragment", OCCLUDE);
    inject(shader, "fragmentShader", "dithering_fragment", GRAIN);
  };

  /** Pale plastic in the very middle, which shows every bit of dirt */
  const core = new MeshPhysicalMaterial({
    color: "#c9bfa6",
    roughness: 0.55,
    specularIntensity: 0.5,
  });
  /** How much of the light the pieces around it let through */
  const exposure = { value: 0 };
  core.onBeforeCompile = (shader) => {
    shader.uniforms.surfaceMap = surfaceMap;
    shader.uniforms.exposure = exposure;
    inject(shader, "vertexShader", "common", `attribute vec2 surface;\nvarying vec2 vSurface;${VERTEX_COMMON}`);
    inject(shader, "vertexShader", "begin_vertex", `${VERTEX_MAIN}\nvSurface = surface;`);
    inject(shader, "fragmentShader", "common", `uniform float exposure;\nvarying vec2 vSurface;${FRAGMENT_COMMON}`);
    inject(shader, "fragmentShader", "color_fragment", `
      ${coverSides(0.7, "0.31")}
      vec4 stains = texture2D(surfaceMap, vLocal.yz * 0.33) * sides.x
        + texture2D(surfaceMap, vLocal.zx * 0.33 + 0.4) * sides.y
        + texture2D(surfaceMap, vLocal.xy * 0.33 + 0.7) * sides.z;
      float scratch = surfaceDetail.a;
      float open = clamp(vSurface.r, 0.0, 1.0);
      float occlusion = open * mix(0.12, 1.0, exposure);

      // Black dust from the pieces, packed into the corners and wiped off what sticks out
      float grime = smoothstep(0.22, 0.8, (1.0 - open) * 0.95 + surfaceDetail.b * 0.55 - vSurface.g * 0.12);
      float film = smoothstep(0.2, 0.7, stains.b) * 0.8;
      float farthest = max(abs(vLocal.x), max(abs(vLocal.y), abs(vLocal.z)));
      // The centers spin on the ends of the posts
      float worn = smoothstep(0.55, 0.585, farthest);
      float rings = texture2D(surfaceMap, vec2(length(flatUv) * 3.1, atan(flatUv.y, flatUv.x) * 0.03)).b;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.62, 0.45), film);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.016, 0.014), max(grime * 0.9, worn * smoothstep(0.2, 0.8, rings) * 0.75));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.027, 0.023), scratch * 0.55);`);
    inject(shader, "fragmentShader", "roughnessmap_fragment", `
      roughnessFactor = clamp(roughnessFactor + grime * 0.3 - film * 0.45 - worn * 0.2 + scratch * 0.15, 0.2, 1.0);`);
    inject(shader, "fragmentShader", "normal_fragment_maps", `${ALONG}
      normal = normalize(normal - along * 0.45);`);
    inject(shader, "fragmentShader", "aomap_fragment", OCCLUDE);
    inject(shader, "fragmentShader", "dithering_fragment", GRAIN);
  };

  /** Screws, springs and magnets: bright once, now dull with a film of grease */
  const steel = new MeshPhysicalMaterial({ color: "#a3a5a9", metalness: 1, roughness: 0.34 });
  steel.onBeforeCompile = (shader) => {
    shader.uniforms.surfaceMap = surfaceMap;
    inject(shader, "vertexShader", "common", VERTEX_COMMON);
    inject(shader, "vertexShader", "begin_vertex", VERTEX_MAIN);
    inject(shader, "fragmentShader", "common", FRAGMENT_COMMON);
    inject(shader, "fragmentShader", "color_fragment", `
      ${coverSides(1.7, "0.13")}
      float tarnish = smoothstep(0.35, 0.85, surfaceDetail.b);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.36, 0.3), tarnish);
      diffuseColor.rgb *= 1.0 - surfaceDetail.a * 0.4;`);
    inject(shader, "fragmentShader", "roughnessmap_fragment", `
      roughnessFactor = clamp(roughnessFactor + tarnish * 0.32 + surfaceDetail.a * 0.2, 0.2, 1.0);`);
    inject(shader, "fragmentShader", "normal_fragment_maps", `${ALONG}
      normal = normalize(normal - along * 0.35);`);
    inject(shader, "fragmentShader", "dithering_fragment", GRAIN);
  };
  return { tile, plastic, core, steel, exposure };
};
