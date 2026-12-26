import { MARCH, type World } from "./shader";

/** A misty rainforest at dawn. There's a paper boat on the river. */
export const rainforest: World = {
  tint: "vec3(0.15, 0.9, 0.3)",
  leak: {
    glow: "#35e05a",
  },
  code: `
  const int STEPS = 90;
  const float STRIDE = 0.7;
  const vec3 SUN = normalize(vec3(0.42, 0.26, -1.0));

  float riverAt(float z) {
    return sin(z * 0.55 + 0.6) * 0.75 + sin(z * 0.23) * 0.5 - 0.1;
  }
  float land(vec2 p) {
    float bank = abs(p.x - riverAt(p.y));
    float valley = smoothstep(0.3, 3.4, bank);
    float hills = fbm(p * 0.33 + 5.0, 3);
    float mountains = smoothstep(-7.0, -17.0, p.y) * (0.5 + noise(p * 0.36) * 2.6);
    return -0.12 + smoothstep(0.24, 0.5, bank) * 0.14 + valley * hills * 1.9 + mountains * smoothstep(0.4, 3.0, bank);
  }

  /** Round treetops, each a little different. Returns distance and which tree. */
  vec2 trees(vec3 p) {
    const float CELL = 0.27;
    vec2 id = floor(p.xz / CELL);
    vec2 best = vec2(1.0, 0.0);
    for (int i = 0; i < 4; i++) {
      vec2 near = id + vec2(i & 1, i >> 1) * sign(fract(p.xz / CELL) - 0.5);
      vec2 random = hash2(near);
      vec2 middle = (near + 0.5 + (random - 0.5) * 0.5) * CELL;
      if (abs(middle.x - riverAt(middle.y)) < 0.5) continue;
      float size = 0.115 + random.x * 0.065;
      float height = land(middle) + 0.1 + random.y * random.y * random.y * 0.34;
      float d = length((p - vec3(middle.x, height, middle.y)) * vec3(1.0, 1.15 - random.x * 0.4, 1.0)) - size;
      if (d < best.x) best = vec2(d, random.x + random.y * 0.5);
    }
    // Clumps of leaves
    if (best.x < 0.12) {
      best.x += (noise(p.xz * 21.0 + p.y * 13.0) - 0.45) * 0.075;
      best.x += (noise(p.zx * 47.0 - p.y * 39.0) - 0.5) * 0.028;
    }
    return best;
  }

  vec3 toBoat(vec3 p) {
    float z = -2.7 + sin(time * 0.08) * 0.5;
    p -= vec3(riverAt(z), 0.012 + sin(time * 1.4) * 0.006, z);
    p.xz *= turn(0.9 + sin(time * 0.3) * 0.25);
    p.xy *= turn(sin(time * 1.1) * 0.06);
    return p;
  }
  float boat(vec3 p) {
    vec3 q = toBoat(p);
    float hull = max(abs(q.z) - 0.028 - q.y * 0.42, abs(q.x) - 0.075 - q.y * 0.75);
    hull = max(hull, abs(q.y - 0.02) - 0.032);
    float sail = max(abs(q.x) + q.y * 0.75 - 0.095, abs(q.z) - 0.009);
    return min(hull, max(sail, -q.y)) * 0.6 - 0.002;
  }

  /** Long necks above the treetops */
  float giants(vec3 p) {
    p -= vec3(0.95, 0.0, -7.4);
    float room = length(p.xz) - 1.9;
    if (room > 0.6) return room;
    float d = 9.0;
    for (int i = 0; i < 3; i++) {
      float n = float(i);
      vec3 q = p - vec3(n * 0.95 - 1.0, 0.45 - n * 0.12, -n * 0.9 + 0.5);
      float size = i == 2 ? 0.55 : 1.0;
      q /= size;
      float y = clamp(q.y / 2.1, 0.0, 1.0);
      float lean = sin(time * 0.22 + n * 2.0) * 0.16;
      vec2 at = vec2(-y * y * 0.62 + lean * y, sin(time * 0.17 + n) * 0.12 * y);
      float neck = max(length(q.xz - at) - mix(0.17, 0.052, sqrt(y)), q.y - 2.1);
      vec3 h = q - vec3(-0.72 + lean, 2.1 + sin(time * 0.4 + n) * 0.03, at.y);
      h.xy *= turn(-0.3);
      float head = length(h * vec3(0.5, 1.15, 1.0)) - 0.075;
      d = min(d, blend(neck, head, 0.09) * size);
    }
    return d * 0.6;
  }

  float map(vec3 p) {
    float d = (p.y - max(land(p.xz), 0.0)) * 0.6;
    if (d < 0.55) d = min(d, trees(p).x * 0.65);
    else d -= 0.4;
    if (p.z < -4.5) d = min(d, giants(p));
    return p.z > -4.0 ? min(d, boat(p)) : d;
  }
  ${MARCH}

  vec3 sky(vec3 ray) {
    float up = max(ray.y, 0.0);
    float sun = max(dot(ray, SUN), 0.0);
    vec3 color = mix(vec3(0.62, 0.6, 0.34), vec3(0.07, 0.26, 0.32), smoothstep(0.0, 0.42, up));
    color += vec3(1.0, 0.75, 0.35) * (pow(sun, 12.0) * 0.35 + pow(sun, 500.0) * 3.0);
    float cloud = fbm(ray.xz / (up + 0.2) * 0.8 + time * 0.015, 5);
    return mix(color, vec3(0.85, 0.72, 0.46), smoothstep(0.42, 0.75, cloud) * 0.5);
  }

  float bird(vec2 at, float n) {
    float flap = sin(time * 5.0 + n * 2.3) * 0.5 + 0.25;
    at.x = abs(at.x);
    float wing = abs(at.y - at.x * flap + at.x * at.x * 9.0 * flap);
    return smoothstep(0.012, 0.003, wing) * smoothstep(0.075, 0.06, at.x);
  }

  vec3 render(vec3 from, vec3 ray) {
    const float FAR = 30.0;
    float t = march(from, ray, FAR);
    vec3 color = sky(ray);
    vec3 p = from + ray * t;
    float sun = max(dot(ray, SUN), 0.0);
    vec3 mist = mix(vec3(0.17, 0.32, 0.25), vec3(1.0, 0.72, 0.32), pow(sun, 6.0) * 0.8);
    if (t < FAR) {
      vec2 tree = trees(p);
      if (p.z > -4.0 && boat(p) < 0.006) {
        vec3 normal = getNormal(p, 0.002);
        color = vec3(0.95, 0.92, 0.84) * (0.4 + max(dot(normal, SUN), 0.0) * 0.8 + max(normal.y, 0.0) * 0.2);
      } else if (p.z < -4.5 && giants(p) < 0.02) {
        vec3 normal = getNormal(p, 0.012);
        float hide = fbm(p.xy * 9.0, 3);
        float rim = pow(1.0 - max(dot(normal, -ray), 0.0), 2.5);
        color = mix(vec3(0.05, 0.075, 0.05), vec3(0.14, 0.13, 0.08), hide);
        color *= max(dot(normal, SUN), 0.0) * 2.0 + 0.5 + max(normal.y, 0.0) * 0.5;
        color += vec3(1.0, 0.75, 0.35) * rim * 0.3;
      } else if (p.y < 0.02 && land(p.xz) < 0.0) {
        vec2 ripple = vec2(
          noise(p.xz * vec2(9.0, 4.0) + vec2(0.0, -time * 0.9)),
          noise(p.xz * vec2(7.0, 5.0) + vec2(4.0, -time * 0.7))
        ) - 0.5;
        vec3 normal = normalize(vec3(ripple.x * 0.12, 1.0, ripple.y * 0.12));
        vec3 mirror = reflect(ray, normal);
        float fresnel = 0.08 + 0.92 * pow(1.0 - max(dot(normal, -ray), 0.0), 4.0);
        float bank = smoothstep(0.1, 0.4, abs(p.x - riverAt(p.z)));
        color = mix(vec3(0.015, 0.09, 0.075), sky(mirror) * (1.0 - bank * 0.65), fresnel);
        color += vec3(1.0, 0.8, 0.45) * pow(max(dot(mirror, SUN), 0.0), 40.0) * 0.8;
      } else {
        vec3 normal = getNormal(p, 0.007 + t * 0.002);
        float leaves = noise(p.xz * 80.0 + p.y * 61.0) * 0.6 + noise(p.xz * 33.0 - p.y * 41.0) * 0.6;
        vec3 leaf = mix(vec3(0.01, 0.055, 0.022), vec3(0.075, 0.16, 0.02), fract(tree.y * 3.7));
        // One in a while is flowering
        leaf = mix(leaf, vec3(0.5, 0.2, 0.03), step(0.975, fract(tree.y * 17.3)));
        if (tree.x > 0.04 + t * 0.003) leaf = vec3(0.045, 0.06, 0.02);
        float lit = max(dot(normal, SUN), 0.0);
        float sheltered = smoothstep(-0.7, 0.75, normal.y);
        color = leaf * (0.45 + leaves * 0.9) * (vec3(1.0, 0.8, 0.5) * lit * 2.6 + vec3(0.35, 0.55, 0.5) * sheltered * 1.15);
        color += vec3(0.4, 0.5, 0.1) * leaf * pow(sun, 3.0) * 4.0 * pow(1.0 - max(dot(normal, -ray), 0.0), 2.0);
      }
      float far = 1.0 - exp(-pow(t * 0.075, 1.8));
      color = mix(color, mist * 0.85, far);
    }
    // Banks of mist caught between the hills
    float low = 0.0;
    for (int i = 1; i <= 5; i++) {
      vec3 q = from + ray * min(t, 16.0) * (float(i) - 0.4) / 5.0;
      low += exp(-abs(q.y - 0.45) * 3.0) * smoothstep(0.35, 0.75, fbm(q.xz * 0.55 + vec2(time * 0.05, 0.0), 3)) * smoothstep(1.5, 5.0, -q.z);
    }
    color = mix(color, mist, (1.0 - exp(-low * 0.6)) * 0.75);
    // Sun through gaps in the clouds
    vec2 fan = ray.xy / -ray.z - SUN.xy / -SUN.z;
    float shaft = noise(vec2(atan(fan.x, fan.y) * 9.0, time * 0.12)) * noise(vec2(atan(fan.x, fan.y) * 21.0, 3.0 - time * 0.09));
    color += vec3(1.0, 0.8, 0.45) * shaft * exp(-length(fan) * 1.9) * 0.42 * smoothstep(1.0, 9.0, t);

    for (int i = 0; i < 6; i++) {
      float n = float(i);
      vec2 at = from.xy + ray.xy / -ray.z * 6.0;
      vec2 flock = vec2(mod(time * 0.22 + 1.0, 9.0) - 4.5, 2.75 + sin(time * 0.3) * 0.1);
      vec2 place = vec2(-abs(n - 2.0) * 0.16, (n - 2.0) * 0.1) + hash2(vec2(n, 1.0)) * 0.06;
      if (t > 6.0) color = mix(color, vec3(0.03, 0.05, 0.05), bird(at - flock - place, n) * 0.85);
    }
    return color;
  }`,
};
