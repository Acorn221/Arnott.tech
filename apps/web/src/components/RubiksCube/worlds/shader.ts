import type { Embers } from "./embers";

/** How far windows are from the middle of their piece: just above the tiles */
export const WINDOW_HEIGHT = 0.508;

/**
 * Every window works out what's behind it by itself. Worlds have x right, y up
 * and z towards the viewer, with the ground around y = 0.
 */
export const VERTEX = `
  attribute vec4 home;
  uniform float reveal;
  varying vec2 vTile;
  varying vec2 vHome;
  varying vec3 vRay;

  void main() {
    // Turns this piece the way up it is on the solved face
    mat2 toHome = mat2(home.z, home.w, -home.w, home.z);
    mat4 toWorld = modelMatrix * instanceMatrix;
    // Clear of the stickers until they're hidden, then down to just cover the cube
    float lift = mix(0.02, -0.014, smoothstep(0.7, 1.0, reveal));
    // The cube's edges are wherever they meet the windows round the corner, so there's nothing between them
    float limit = ${1 + WINDOW_HEIGHT} + lift;
    vec2 onFace = toHome * position.xy + home.xy;
    onFace = mix(onFace, sign(onFace) * limit, step(1.5, abs(onFace)));
    vec2 tile = (onFace - home.xy) * toHome;
    vec4 at = toWorld * vec4(tile, lift, 1.0);
    vec3 ray = transpose(mat3(toWorld)) * (at.xyz - cameraPosition);

    vTile = tile;
    vHome = onFace;
    vRay = vec3(toHome * ray.xy, ray.z);
    gl_Position = projectionMatrix * viewMatrix * at;
  }`;

const COMMON = `
  uniform float time;
  uniform float reveal;
  varying vec2 vTile;
  varying vec2 vHome;
  varying vec3 vRay;

  float hash(vec2 p) {
    // With integers, as rounding errors in floats show up as square patches
    uvec2 q = uvec2(ivec2(floor(p * 8.0 + 0.5))) * uvec2(1597334673u, 3812015801u);
    uint n = (q.x ^ q.y) * 1597334673u;
    n ^= n >> 15;
    n *= 2246822519u;
    return float((n ^ (n >> 13)) >> 8) / 16777216.0;
  }
  vec2 hash2(vec2 p) {
    return vec2(hash(p), hash(p + 17.17));
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1, 0)), f.x),
      mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x),
      f.y
    );
  }
  const mat2 TWIST = mat2(0.8, 0.6, -0.6, 0.8);
  float fbm(vec2 p, int octaves) {
    float sum = 0.0;
    float weight = 0.5;
    for (int i = 0; i < octaves; i++) {
      sum += noise(p) * weight;
      p = TWIST * p * 2.03 + 3.1;
      weight *= 0.5;
    }
    return sum;
  }
  mat2 turn(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, s, -s, c);
  }
  float box(vec3 p, vec3 size, float radius) {
    vec3 q = abs(p) - size + radius;
    return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - radius;
  }
  float cylinder(vec3 p, float radius, float halfHeight) {
    vec2 q = vec2(length(p.xz) - radius, abs(p.y) - halfHeight);
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0));
  }
  float blend(float a, float b, float k) {
    float h = max(k - abs(a - b), 0.0) / k;
    return min(a, b) - h * h * k * 0.25;
  }
  /** Light from a small glowing point, unless something's in front of it */
  float glow(vec3 from, vec3 ray, vec3 at, float far, float size) {
    float along = clamp(dot(at - from, ray), 0.0, far);
    vec3 away = from + ray * along - at;
    return size * size / (size * size + dot(away, away)) * step(along, far - 0.001);
  }`;

/** Needs a map(p) for the world, as the distance to the nearest surface */
export const MARCH = `
  float march(vec3 from, vec3 ray, float far) {
    float t = 0.02;
    for (int i = 0; i < STEPS; i++) {
      float d = map(from + ray * t);
      if (d < 0.0012 * (1.0 + t)) break;
      t += d * STRIDE;
      if (t > far) return far;
    }
    return t;
  }
  vec3 getNormal(vec3 p, float size) {
    // In a loop as it compiles much faster than four copies of the world
    vec3 normal = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec3 e = 2.0 * vec3(((i + 3) >> 1) & 1, (i >> 1) & 1, i & 1) - 1.0;
      normal += e * map(p + e * size);
    }
    return normalize(normal);
  }`;

export interface World {
  /** GLSL with a render(from, ray) that returns a colour */
  code: string;
  /** Edge light as it opens */
  tint: string;
  /** Looked down into from the sky, for the top and bottom of the cube */
  isAerial?: boolean;
  embers?: Embers;
}

export const createFragment = ({ code, tint, isAerial }: World) => `
  ${COMMON}
  ${code}

  void main() {
    // From the middle of the face outwards
    float wait = length(vHome) / 2.1 * 0.45;
    float progress = clamp(reveal * 1.45 - wait, 0.0, 1.0);
    // Starts as light on the stickers, which then spreads over the gaps
    float spread = smoothstep(0.36, 0.62, reveal);
    // Past the edges of the cube, so the gaps there close along with the others
    float halfSize = mix(0.418, 0.54, spread);
    float corner = mix(0.105, 0.0, spread);
    vec2 q = abs(vTile) - halfSize + corner;
    float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
    // Once open they overlap a little, so there are no seams between them
    float shown = smoothstep(0.0, 0.3, progress) * (1.0 - smoothstep(-0.012, 0.0, edge) * (1.0 - spread));
    if (shown <= 0.0 || (spread < 1.0 && edge > 0.0)) discard;

    // Bent like it's going into thick glass, then spread by a wide lens to fit the world in
    vec3 toSurface = normalize(vRay);
    // Seen from so far to the side, it's only a stray line along the next face
    float facing = -toSurface.z;
    if (spread == 1.0 && facing < 0.014) discard;
    vec3 bent = refract(toSurface, vec3(0, 0, 1), 0.5);
    vec2 slope = bent.xy / -bent.z + vHome * 0.2;
    ${
      isAerial
        ? `vec3 ray = normalize(vec3(slope.x, -1.0, -slope.y - 0.45));
    vec3 from = vec3(vHome.x * 0.7, 5.0, -vHome.y * 0.7);`
        : `vec3 ray = normalize(vec3(slope, -1.0));
    vec3 from = vec3(vHome.x * 0.7, vHome.y * 0.7 + 1.7, 0.0);`
    }
    vec3 tint = ${tint};
    float clear = smoothstep(0.55, 1.0, progress);
    vec3 color = vec3(0.0);
    if (clear > 0.0) {
      // Drifts in as it clears
      float back = 1.0 - smoothstep(0.25, 1.0, reveal);
      from -= ray * back * back * 1.1;
      color = max(render(from, ray), 0.0);
    }
    color += tint * 0.12 * pow(1.0 - abs(toSurface.z), 4.0);
    color = mix(tint * 0.1, color, smoothstep(0.014, 0.16, facing));
    // A wave of light with the world behind it
    float flood = 1.0 - clear;
    color = mix(color, tint * 0.75 + 0.02, flood * flood) + (tint + 0.1) * clear * flood * flood * 2.2;
    // Filmic, like the rest of the cube
    color = color * (2.51 * color + 0.03) / (color * (2.43 * color + 0.59) + 0.14);
    gl_FragColor = vec4(clamp(color, 0.0, 1.0), shown);
    #include <colorspace_fragment>
  }`;
