import { MARCH, type World } from "./shader";

/** Sea ice from above the northern lights. Someone's been building snowmen. */
export const arctic: World = {
  tint: "vec3(0.55, 0.9, 1.0)",
  isAerial: true,
  leak: {
    glow: "#58ffd8",
    flicker: (time) => 0.9 + 0.2 * Math.sin(time * 0.6),
  },
  code: `
  const int STEPS = 70;
  const float STRIDE = 0.6;
  const vec3 SUN = normalize(vec3(-0.7, 0.42, -0.45));

  /** How far from the nearest crack, and which sheet of ice this is */
  vec2 sheets(vec2 p) {
    p = p * 0.72 + (vec2(noise(p * 0.8), noise(p * 0.8 + 9.0)) - 0.5) * 0.7;
    // Ragged where they broke apart
    p += (vec2(noise(p * 9.0), noise(p * 9.0 + 5.0)) - 0.5) * 0.07;
    vec2 id = floor(p);
    vec2 f = fract(p);
    float first = 9.0;
    float second = 9.0;
    float which = 0.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 cell = vec2(x, y);
        vec2 at = cell + 0.5 + (hash2(id + cell) - 0.5) * 0.85 - f;
        float d = length(at);
        if (d < first) {
          second = first;
          first = d;
          which = hash(id + cell + 3.3);
        } else second = min(second, d);
      }
    }
    return vec2(second - first, which);
  }
  float ice(vec2 p) {
    vec2 sheet = sheets(p);
    float solid = smoothstep(0.1, 0.15, sheet.x + (noise(p * 0.7 + 3.0) - 0.5) * 0.16);
    float drifts = fbm(p * vec2(1.5, 2.6), 3) * 0.12;
    float peak = smoothstep(0.72, 0.98, sheet.y) * smoothstep(0.22, 0.75, sheet.x);
    float crags = 1.0 - abs(fbm(p * 1.9, 4) * 2.0 - 0.95);
    float height = 0.09 + drifts + peak * crags * 1.35;
    // Somewhere flat to camp
    float level = smoothstep(0.95, 0.45, length(p - vec2(0.3, -1.95)));
    return max(solid, level) * mix(height, 0.17, level) - 0.05;
  }

  const vec2 CAMP = vec2(0.42, -2.0);
  float camp(vec3 p) {
    vec3 q = p - vec3(CAMP.x, max(ice(CAMP), 0.0), CAMP.y);
    float igloo = max(length(q) - 0.17, -q.y);
    float porch = max(length(q.xy) - 0.075, abs(q.z - 0.17) - 0.07);
    igloo = min(igloo, porch);
    // Three swirls and a point
    vec3 s = q - vec3(-0.36, 0.0, 0.12);
    float swirl = blend(length((s - vec3(0, 0.03, 0)) * vec3(1, 1.7, 1)) - 0.095, length((s - vec3(0.008, 0.095, 0)) * vec3(1, 1.6, 1)) - 0.066, 0.02);
    swirl = blend(swirl, length((s - vec3(-0.004, 0.145, 0)) * vec3(1, 1.4, 1)) - 0.041, 0.015);
    swirl = blend(swirl, length((s - vec3(0.01, 0.187, 0)) * vec3(1.3, 0.8, 1.3)) - 0.017, 0.02);
    return min(igloo, swirl * 0.7);
  }

  float map(vec3 p) {
    float d = p.y > 1.7 ? p.y - 1.5 : (p.y - max(ice(p.xz), 0.0)) * 0.6;
    return p.y < 1.0 ? min(d, camp(p)) : d;
  }
  ${MARCH}

  vec3 auroraColor(float height) {
    return mix(vec3(0.05, 1.0, 0.45), vec3(0.45, 0.15, 1.0), smoothstep(1.7, 3.3, height));
  }
  /** Bright along winding lines, like curtains seen from above */
  float curtain(vec2 p) {
    p += (vec2(fbm(p * 0.45 + time * 0.04, 3), fbm(p * 0.45 + 7.0 - time * 0.03, 3)) - 0.45) * 2.8;
    float line = abs(sin(p.y * 1.0 + p.x * 0.28 + 0.8));
    return exp(-line * 9.0) * (0.35 + 0.9 * noise(p * vec2(2.4, 0.5) + time * 0.25));
  }

  /** A whale swimming by underneath, brightest along its outline */
  vec2 whale(vec2 p) {
    float trip = time * 0.032;
    float n = floor(trip);
    float heading = (hash(vec2(n, 1.0)) - 0.5) * 1.3 + (hash(vec2(n, 2.0)) > 0.5 ? 0.0 : 3.14159);
    p -= vec2((hash(vec2(n, 3.0)) - 0.5) * 1.0, -2.5);
    p *= turn(heading);
    p.x -= (fract(trip) - 0.5) * 11.0;
    p.y += sin(p.x * 1.5 - time * 1.1) * 0.07 * smoothstep(0.5, -1.4, p.x);
    float body = abs(p.y) - 0.29 * smoothstep(-1.5, 0.35, p.x) * sqrt(max(1.0 - pow(max(p.x - 0.2, 0.0) / 0.95, 2.0), 0.0));
    body = max(body, abs(p.x + 0.15) - 1.3);
    vec2 fin = vec2(p.x - 0.32 + abs(p.y) * 0.62, abs(p.y) - 0.48);
    float fins = max(abs(fin.x) - 0.1 + max(fin.y, 0.0) * 0.2, abs(fin.y) - 0.3);
    vec2 tail = vec2(p.x + 1.42 + abs(p.y) * 0.55, abs(p.y) - 0.18);
    float fluke = max(abs(tail.x) - 0.12 + max(tail.y, 0.0) * 0.35, abs(tail.y) - 0.24);
    float d = min(body, min(fins, fluke));
    return vec2(smoothstep(0.03, -0.03, d), exp(-abs(d) * 13.0));
  }

  vec3 render(vec3 from, vec3 ray) {
    const float FAR = 22.0;
    float t = march(from, ray, FAR);
    vec3 p = from + ray * t;
    vec3 above = auroraColor(2.0) * (curtain(p.xz) * 0.8 + 0.12);
    vec3 color;
    bool isCamp = camp(p) < 0.01;
    if (!isCamp && ice(p.xz) < 0.012) {
      vec3 normal = normalize(vec3(noise(p.xz * 8.0 + time * 0.3) - 0.5, 9.0, noise(p.xz * 8.0 + 5.0 - time * 0.3) - 0.5));
      float shallow = smoothstep(-0.05, 0.012, ice(p.xz));
      color = mix(vec3(0.002, 0.014, 0.04), vec3(0.02, 0.17, 0.22), shallow * shallow);
      vec2 below = whale(p.xz);
      color = mix(color, vec3(0.004, 0.05, 0.08), below.x);
      color += vec3(0.1, 0.85, 0.9) * (below.y * 0.75 + below.x * 0.12);
      vec3 mirror = reflect(ray, normal);
      color += auroraColor(1.9) * curtain(p.xz + mirror.xz / mirror.y * 2.0) * 0.8;
    } else {
      vec3 normal = getNormal(p, 0.012);
      float steep = 1.0 - normal.y;
      vec3 snow = mix(vec3(0.86, 0.9, 0.95), vec3(0.2, 0.5, 0.66), smoothstep(0.25, 0.75, steep) * 0.75);
      if (isCamp) snow = vec3(0.92, 0.93, 0.96);
      float lit = max(dot(normal, SUN), 0.0);
      color = snow * (vec3(1.0, 0.74, 0.68) * lit * 0.8 + vec3(0.075, 0.12, 0.23));
      color += snow * above * 0.55;
      vec2 below = whale(p.xz);
      if (!isCamp) color = mix(color, color * vec3(0.3, 0.62, 0.75), below.x * 0.6) + vec3(0.02, 0.3, 0.36) * below.y * 0.7;
      float sparkle = hash(floor(p.xz * 90.0));
      color += step(0.996, sparkle) * max(sin(time * 2.0 + sparkle * 900.0), 0.0) * 0.5;
      vec3 q = p - vec3(CAMP.x, max(ice(CAMP), 0.0), CAMP.y);
      if (isCamp && q.x > -0.2) {
        float brick = smoothstep(0.0, 0.12, abs(fract(q.y * 24.0) - 0.5)) * smoothstep(0.0, 0.1, abs(fract(atan(q.x, q.z) * 3.5 + floor(q.y * 24.0) * 0.5) - 0.5));
        color *= 0.65 + 0.35 * brick;
        float door = smoothstep(0.06, 0.045, length(q.xy)) * step(0.23, q.z);
        color = mix(color, vec3(1.6, 0.7, 0.2), door);
      }
      float warm = 0.03 / (0.03 + dot(q - vec3(0, 0, 0.42), q - vec3(0, 0, 0.42)));
      color += vec3(1.0, 0.45, 0.13) * warm * 0.55 * step(0.2, q.z);
    }
    color = mix(color, vec3(0.05, 0.12, 0.23), 1.0 - exp(-pow(max(t - 4.0, 0.0) * 0.12, 1.6)));

    vec3 lights = vec3(0.0);
    for (int i = 0; i < 14; i++) {
      float height = 3.4 - float(i) * 0.13;
      float at = (from.y - height) / -ray.y;
      if (at > t) break;
      lights += auroraColor(height) * curtain((from + ray * at).xz) * smoothstep(3.5, 2.2, height);
    }
    color = color * (1.0 - min(dot(lights, vec3(0.02)), 0.4)) + lights * 0.16;
    return color;
  }`,
};
