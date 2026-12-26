import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  GreaterDepth,
  type IUniform,
  LessDepth,
  Matrix3,
  Mesh,
  OneFactor,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";

export interface Leak {
  /** Of the light coming out of the window */
  glow: string;
  /** How bright it is over time, around 1 */
  flicker?: (time: number) => number;
  /** What flies out with it */
  particles?: {
    color: string;
    /** How far it gets blown up the face, or down if negative */
    rise: number;
    sway: number;
    speed: number;
    size: number;
  };
}

const PER_WORLD = 70;
/** How far light reaches from the cube's middle */
const REACH = 3;

/** Safari shows colours brighter than their opacity allows differently, so only as see-through as they're dim */
const OPACITY = `
    gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 1.0);
    gl_FragColor.a = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));`;

const GLOW_VERTEX = `
  varying vec3 vAt;
  varying vec3 vEye;
  void main() {
    vAt = position;
    vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const GLOW_FRAGMENT = `
  uniform vec3 colors[COUNT];
  uniform vec3 normals[COUNT];
  uniform float time;
  uniform float reveal;
  uniform float steady;
  uniform vec2 resolution;
  varying vec3 vAt;
  varying vec3 vEye;

  float hash(vec3 p) {
    p = fract(p * 0.3183 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z
    );
  }
  vec2 hitBox(vec3 from, vec3 ray, float size) {
    vec3 a = (-size - from) / ray;
    vec3 b = (size - from) / ray;
    vec3 near = min(a, b);
    vec3 far = max(a, b);
    return vec2(max(near.x, max(near.y, near.z)), min(far.x, min(far.y, far.z)));
  }

  void main() {
    const int STEPS = 14;
    vec3 ray = normalize(vAt - vEye);
    vec2 room = hitBox(vEye, ray, REACH);
    float end = room.y;
    float shown = 1.0;
    #ifdef ON_CUBE
      // Only what's in front, and barely, to keep the pictures clear
      vec2 cube = hitBox(vEye, ray, 1.5);
      end = cube.x < cube.y ? cube.x : dot(-vEye, ray);
      vec3 on = abs(vEye + ray * end);
      float middle = on.x + on.y + on.z - max(on.x, max(on.y, on.z)) - min(on.x, min(on.y, on.z));
      shown = mix(0.04, 0.2, smoothstep(0.9, 1.5, middle));
    #endif

    vec3 toEye = normalize(vEye);
    vec3 light = vec3(0.0);
    for (int i = 0; i < COUNT; i++) {
      vec3 normal = normals[i];
      // The one being looked at stands out from the rest
      float strength = mix(0.6, 2.4, smoothstep(0.35, 1.0, dot(toEye, normal)));
      // Only steps through where there's light, or the start of it would look jagged
      float height0 = dot(vEye, normal) - 1.5;
      float climb = dot(ray, normal);
      climb = abs(climb) < 0.0001 ? 0.0001 : climb;
      vec2 lit = vec2(-height0, 1.6 - height0) / climb;
      float from = max(room.x, min(lit.x, lit.y));
      float size = (min(end, max(lit.x, lit.y)) - from) / float(STEPS);
      if (size <= 0.0) continue;
      float sum = 0.0;
      for (int j = 0; j < STEPS; j++) {
        vec3 p = vEye + ray * (from + (float(j) + 0.5) * size);
        float height = dot(p, normal) - 1.5;
        vec3 across = p - normal * dot(p, normal);
        // Spreads out as it goes
        vec3 past = max(abs(across) - 1.38 - 0.3 * height, 0.0);
        float beam = exp(-dot(past, past) * 7.0 / (0.25 + height));
        // Broken into shafts by whatever is moving inside
        float shafts = noise(across * 2.6 / (1.0 + height * 0.25) + normal * time * 0.25);
        sum += beam * exp(-height * 2.4) * (0.2 + shafts * shafts * 2.0);
      }
      light += colors[i] * strength * sum * size * 0.15;
    }
    // Gone before the edge of the canvas
    vec2 edge = min(gl_FragCoord.xy, resolution - gl_FragCoord.xy) / resolution.y;
    light *= smoothstep(0.0, 0.16, min(edge.x, edge.y)) * reveal * reveal * shown * steady;
    gl_FragColor = vec4(1.0 - exp(-light), 1.0);
    #include <colorspace_fragment>
    // Hides the bands between such similar colours
    gl_FragColor.rgb += (fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))) - 0.5) / 255.0;
    ${OPACITY}
  }`;

const PARTICLE_VERTEX = `
  attribute vec4 seed;
  attribute float world;
  uniform mat3 bases[COUNT];
  uniform vec3 tints[COUNT];
  uniform vec4 motions[COUNT];
  uniform float time;
  uniform float reveal;
  uniform vec2 resolution;
  varying vec3 vTint;
  varying float vFade;

  void main() {
    int which = int(world + 0.5);
    vec4 motion = motions[which];
    float age = fract(time * motion.z * (0.6 + seed.z * 0.8) + seed.w);
    float outward = age * (0.5 + seed.z * 1.6);
    vec2 at = (seed.xy - 0.5) * (2.6 + outward * 0.9);
    at += vec2(
      sin(time * 0.9 + seed.w * 40.0) * motion.y * age,
      motion.x * age * age + cos(time * 0.7 + seed.z * 30.0) * motion.y * 0.5 * age
    );
    vec3 p = bases[which] * vec3(at, 1.52 + outward);
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    vTint = tints[which];
    vFade = sin(age * 3.14159) * reveal * (0.55 + 0.45 * sin(time * (2.0 + seed.x * 4.0) + seed.y * 20.0));
    gl_Position = projectionMatrix * view;
    // Soft edges make them look half the size
    gl_PointSize = motion.w * (0.5 + seed.y) * resolution.y * projectionMatrix[1][1] / -view.z;
  }`;

const PARTICLE_FRAGMENT = `
  varying vec3 vTint;
  varying float vFade;
  void main() {
    float away = length(gl_PointCoord - 0.5) * 2.0;
    float light = exp(-away * away * 5.0) * 0.55 + smoothstep(0.32, 0.12, away) * 0.9;
    gl_FragColor = vec4(vTint * light * vFade * smoothstep(1.0, 0.7, away), 1.0);
    #include <colorspace_fragment>
    ${OPACITY}
  }`;

/** Light and small things getting out of the worlds */
export const createAura = (
  leaks: Leak[],
  time: IUniform<number>,
  reveal: IUniform<number>,
) => {
  const defines = { COUNT: leaks.length, REACH: REACH.toFixed(1) };
  const steady = { value: 1 };
  const resolution = { value: new Vector2(1, 1) };
  const glows = leaks.map(({ glow }) => new Color(glow));
  const colors = glows.map((color) => color.clone());
  const normals = leaks.map(() => new Vector3(0, 0, 1));
  const bases = leaks.map(() => new Matrix3());
  const blending = {
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    transparent: true,
    depthWrite: false,
  } as const;

  const uniforms = {
    time,
    reveal,
    resolution,
    steady,
    colors: { value: colors },
    normals: { value: normals },
  };
  const box = new BoxGeometry(REACH * 2, REACH * 2, REACH * 2);
  // Around the cube and in front of it separately, so the edge between them is the cube's real outline
  const [around, onCube] = [false, true].map(
    (isOnCube) =>
      new Mesh(
        box,
        new ShaderMaterial({
          ...blending,
          defines: isOnCube ? { ...defines, ON_CUBE: 1 } : defines,
          uniforms,
          vertexShader: GLOW_VERTEX,
          fragmentShader: GLOW_FRAGMENT,
          side: BackSide,
          depthFunc: isOnCube ? GreaterDepth : LessDepth,
        }),
      ),
  );

  const sources = leaks.flatMap(({ particles: source }, which) => (source ? { ...source, which } : []));
  const count = sources.length * PER_WORLD;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute(
    "seed",
    new BufferAttribute(Float32Array.from({ length: count * 4 }, Math.random), 4),
  );
  geometry.setAttribute(
    "world",
    new BufferAttribute(Float32Array.from({ length: count }, (_, i) => sources[Math.floor(i / PER_WORLD)].which), 1),
  );
  const particles = new Points(
    geometry,
    new ShaderMaterial({
      ...blending,
      defines,
      uniforms: {
        time,
        reveal,
        resolution,
        bases: { value: bases },
        tints: { value: leaks.map((leak) => new Color(leak.particles?.color)) },
        motions: {
          value: leaks.flatMap(({ particles: source }) =>
            source ? [source.rise, source.sway, source.speed, source.size] : [0, 0, 0, 0],
          ),
        },
      },
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
    }),
  );
  const objects = [around, onCube, particles];
  for (const [i, object] of objects.entries()) {
    object.frustumCulled = false;
    object.renderOrder = i + 1;
  }

  return {
    objects,
    /** Which way a world's face is pointing */
    face(which: number, right: Vector3, up: Vector3, normal: Vector3) {
      normals[which].copy(normal);
      bases[which].set(right.x, up.x, normal.x, right.y, up.y, normal.y, right.z, up.z, normal.z);
    },
    /** Dims while a layer's turning, as light would come out at all angles */
    step(width: number, height: number, turned: number) {
      steady.value = 1 - Math.min(Math.abs(Math.sin(turned * 2)) * 4, 1);
      resolution.value.set(width, height);
      for (const [i, { flicker }] of leaks.entries()) {
        colors[i].copy(glows[i]).multiplyScalar(flicker?.(time.value) ?? 1);
      }
    },
    dispose() {
      for (const { geometry: shape, material } of objects) {
        shape.dispose();
        material.dispose();
      }
    },
  };
};
