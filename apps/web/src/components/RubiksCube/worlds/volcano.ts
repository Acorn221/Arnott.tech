import { MARCH, type World } from "./shader";

/** An erupting volcano. Someone's left their lighter on a rock. */
export const volcano: World = {
  tint: "vec3(1.0, 0.12, 0.03)",
  leak: {
    glow: "#ff3407",
    flicker: (time) => 1 + 0.16 * Math.sin(time * 1.3) + 0.1 * Math.sin(time * 7.1),
    particles: { color: "#ff6a1c", rise: 0.9, sway: 0.4, speed: 0.17, size: 0.026 },
  },
  code: `
  const int STEPS = 80;
  const float STRIDE = 0.62;
  const vec3 PEAK = vec3(-0.5, 3.15, -10.5);
  const vec3 LAVA = vec3(1.0, 0.17, 0.02);

  float ground(vec2 p, int octaves) {
    float away = length(p - PEAK.xz);
    float cone = 3.9 * exp(-away * 0.42);
    cone = min(cone, 3.05 + away * 0.45);
    float gullies = abs(noise(vec2(atan(p.x - PEAK.x, p.y - PEAK.z) * 5.0, away * 0.5)) - 0.5);
    float rough = fbm(p * 1.15, octaves);
    float ridges = 1.0 - abs(rough * 2.0 - 0.95);
    return cone + gullies * min(cone, 1.0) * 0.45 + ridges * 0.52 - 0.45;
  }

  const vec3 LIGHTER = vec3(0.58, 0.0, -2.1);
  vec3 toLighter(vec3 p) {
    p -= vec3(LIGHTER.x, ground(LIGHTER.xz, 3) + 0.075, LIGHTER.z);
    p.xz *= turn(0.5);
    return p;
  }
  float lighter(vec3 p) {
    vec3 q = toLighter(p);
    float body = box(q, vec3(0.05, 0.075, 0.022), 0.01);
    float lid = box(q - vec3(-0.085, 0.09, 0), vec3(0.032, 0.05, 0.022), 0.01);
    return min(min(body, lid), box(q - vec3(0.0, 0.09, 0), vec3(0.028, 0.025, 0.014), 0.004));
  }

  float map(vec3 p) {
    float d = (p.y - ground(p.xz, 4)) * 0.72;
    return p.z > -3.0 ? min(d, lighter(p)) : d;
  }
  ${MARCH}

  float flash() {
    float n = floor(time * 0.6);
    return step(0.62, hash(vec2(n, 2.0))) * exp(-fract(time * 0.6) * 9.0);
  }
  float pulse() {
    return 0.85 + 0.15 * sin(time * 1.3) + 0.1 * sin(time * 3.7);
  }

  vec3 sky(vec3 from, vec3 ray) {
    vec3 color = mix(vec3(0.15, 0.022, 0.012), vec3(0.012, 0.005, 0.01), smoothstep(-0.02, 0.36, ray.y));
    float far = (PEAK.z - from.z) / ray.z;
    vec2 at = (from + ray * far).xy - PEAK.xy;
    color += LAVA * 0.38 * exp(-length(at * vec2(0.6, 0.8)) * 0.75) * pulse();
    float smog = fbm(at * vec2(0.3, 0.8) + vec2(time * 0.04, 0.0), 4);
    color *= 0.55 + smog * 0.9;
    // Ash pours up out of the crater, leaning with the wind
    float rise = max(at.y + 0.3, 0.0);
    vec2 q = vec2(at.x - rise * rise * 0.1, at.y);
    float billow = fbm(q * 1.5 + vec2(0.0, -time * 0.4), 5);
    float detail = fbm(q * 3.4 + billow * 2.2 + vec2(0.0, -time * 0.55), 4);
    float width = 0.42 + rise * 0.42;
    float ash = smoothstep(width, width * 0.45, abs(q.x) + (billow - 0.45) * 1.3) * step(-0.3, at.y);
    float under = exp(-rise * 0.85) * pulse();
    vec3 smoke = mix(vec3(0.018, 0.013, 0.016), vec3(0.13, 0.085, 0.08), detail);
    smoke += LAVA * under * smoothstep(0.62, 0.25, detail) * 1.7;
    smoke += vec3(0.7, 0.6, 1.0) * flash() * smoothstep(0.35, 0.7, detail) * exp(-abs(rise - 1.6)) * 1.6;
    color = mix(color, smoke, ash);
    // Lightning in the ash
    float zigzag = at.x - rise * rise * 0.1 - (fbm(vec2(at.y * 2.2, floor(time * 0.6)), 4) - 0.47) * 1.9;
    color += vec3(0.8, 0.7, 1.0) * flash() * 0.012 / (abs(zigzag) + 0.008) * smoothstep(0.3, 0.7, rise) * smoothstep(3.2, 2.0, rise);
    // The fountain
    float jet = exp(-abs(at.x) * (7.0 - rise * 2.0)) * smoothstep(1.25, 0.0, rise + noise(vec2(at.x * 9.0, time * 5.0)) * 0.5);
    return color + vec3(1.0, 0.4, 0.08) * jet * 2.6 * pulse();
  }

  /** Pointed, with a scalloped trailing edge like a bat's */
  float wing(vec2 p, float beat) {
    float reach = p.y / beat;
    float front = 0.14 + 0.1 * reach - 0.52 * reach * reach;
    float back = -0.17 - 0.13 * reach + 0.09 * abs(sin(reach * 8.5)) * (1.0 - reach);
    return max(max(p.x - front, back - p.x), max(-reach, reach - 1.0) * abs(beat)) * 0.7;
  }
  /** A dragon, side on, with its nose at positive x */
  float dragon(vec2 p, float beat) {
    // The tail trails behind in a wave, and the neck lifts
    float along = p.x;
    float spine = sin(along * 6.0 + time * 2.2) * 0.05 * smoothstep(-0.05, -0.7, along) + smoothstep(0.12, 0.42, along) * 0.075;
    float width = mix(0.004, 0.05, smoothstep(-0.75, 0.0, along)) * mix(1.0, 0.36, smoothstep(0.05, 0.3, along));
    float body = max(abs(p.y - spine) - width, abs(along + 0.16) - 0.6);
    vec2 h = turn(0.25) * (p - vec2(0.46, 0.07));
    float head = max(abs(h.y) - 0.032 + max(h.x, 0.0) * 0.28, abs(h.x) - 0.075);
    vec2 horn = p - vec2(0.4, 0.105);
    float horns = max(abs(horn.y + horn.x * 0.45) - 0.008, abs(horn.x + 0.03) - 0.05);
    vec2 tip = p - vec2(-0.76, sin(-4.5 + time * 2.2) * 0.05);
    float barb = abs(tip.x) * 0.6 + abs(tip.y) - 0.032;
    float wings = min(wing(p, beat), wing(p - vec2(0.07, 0.0), beat * 0.82 + 0.06));
    return min(min(min(body, head), min(horns, barb)), wings);
  }

  vec3 render(vec3 from, vec3 ray) {
    const float FAR = 24.0;
    float t = march(from, ray, FAR);
    vec3 color = sky(from, ray);
    vec3 p = from + ray * t;
    if (t < FAR) {
      vec3 normal = getNormal(p, 0.006 + t * 0.001);
      vec3 toPeak = normalize(PEAK + vec3(0, 1.2, 0) - p);
      if (p.z > -3.0 && lighter(p) < 0.004) {
        vec3 mirror = reflect(ray, normal);
        color = vec3(0.16, 0.15, 0.14) * (0.4 + max(mirror.y, 0.0)) + LAVA * pow(max(dot(mirror, toPeak), 0.0), 3.0) * 0.8;
      } else {
        float away = length(p.xz - PEAK.xz);
        float grain = fbm(p.xz * 6.0, 3);
        vec3 rock = vec3(0.03, 0.024, 0.026) * (0.5 + grain * 1.4);
        color = rock * (0.35 + max(normal.y, 0.0) * 0.5);
        color += rock * LAVA * max(dot(normal, toPeak), 0.0) * 13.0 * pulse();
        color += vec3(0.5, 0.12, 0.05) * pow(1.0 - max(dot(normal, -ray), 0.0), 4.0) * 0.12;
        // Rivers down the slopes
        float angle = atan(p.x - PEAK.x, p.z - PEAK.z);
        float bend = fbm(vec2(away * 0.9, 3.0), 3) * 1.6;
        float stream = abs(noise(vec2(angle * 2.1 + bend, away * 0.12)) - 0.5);
        float river = smoothstep(0.05, 0.012, stream) * smoothstep(7.2, 2.0, away);
        // Cracks in the plain, where the crust has split
        vec2 warp = p.xz * 0.95 + fbm(p.xz * 1.4, 3) * 1.1;
        float crack = abs(noise(warp) - 0.5);
        float low = smoothstep(0.28, 0.02, p.y);
        float split = smoothstep(0.045, 0.004, crack) * low;
        float flow = 0.55 + 0.75 * fbm(vec2(p.x * 5.0, p.z * 5.0 - time * 0.5), 3);
        float heat = max(river, split) * flow;
        color += mix(LAVA, vec3(1.0, 0.55, 0.14), heat * heat) * heat * 3.4;
        color += LAVA * exp(-crack * 16.0) * low * 0.16 + LAVA * exp(-stream * 17.0) * smoothstep(7.0, 1.5, away) * 0.22;
      }
      float haze = 1.0 - exp(-pow(t * 0.06, 2.0));
      color = mix(color, vec3(0.085, 0.015, 0.01), haze * 0.8);
    }
    // Circles the summit, in front then behind
    float lap = time * 0.24;
    float dragonZ = -8.2 + sin(lap) * 1.7;
    float far = (dragonZ - from.z) / ray.z;
    if (far < t) {
      vec2 at = (from + ray * far).xy - vec2(-0.4 + cos(lap) * 2.7, 4.0 + sin(lap * 1.7) * 0.25);
      at.x *= sin(lap) > 0.0 ? -1.0 : 1.0;
      at /= 1.7 + 0.5 * sin(lap);
      at.x /= max(abs(sin(lap)), 0.5);
      float beat = sin(time * 2.4) * 0.42 + 0.2;
      beat = abs(beat) < 0.08 ? (beat < 0.0 ? -0.08 : 0.08) : beat;
      float shape = smoothstep(0.008, -0.004, dragon(at, beat));
      color = mix(color, vec3(0.012, 0.003, 0.004) + LAVA * 0.03 * smoothstep(0.02, -0.06, at.y), shape);
    }
    // Rocks thrown out of the crater
    for (int i = 0; i < 9; i++) {
      float n = float(i);
      float age = fract(time * 0.21 + hash(vec2(n, 11.0)));
      float toss = floor(time * 0.21 + hash(vec2(n, 11.0)));
      vec2 kick = vec2((hash(vec2(n, toss)) - 0.5) * 3.6, 2.6 + hash(vec2(n, toss + 9.0)) * 2.2);
      vec3 at = PEAK + vec3(kick.x * age, 0.1 + kick.y * age - 4.6 * age * age, 0.6 + age);
      color += vec3(1.0, 0.3, 0.05) * glow(from, ray, at, t, 0.035) * 3.0 * (1.0 - age * 0.6);
    }
    vec3 flame = vec3(LIGHTER.x, ground(LIGHTER.xz, 3) + 0.225, LIGHTER.z);
    flame.x += sin(time * 9.0) * 0.004;
    color += vec3(1.0, 0.5, 0.12) * glow(from, ray, flame, t + 0.05, 0.022) * 2.2;

    for (int i = 0; i < 16; i++) {
      float n = float(i);
      float age = fract(time * (0.07 + 0.07 * hash(vec2(n, 1.0))) + hash(vec2(n, 2.0)));
      vec3 at = vec3(
        (hash(vec2(n, 3.0)) - 0.5) * 5.0 + sin(time * 0.9 + n * 2.0) * 0.25 + age * 0.8,
        age * 3.6,
        -1.0 - hash(vec2(n, 4.0)) * 5.0
      );
      color += vec3(1.0, 0.33, 0.06) * glow(from, ray, at, t, 0.013) * sin(age * 3.14159) * 3.0;
    }
    return color;
  }`,
};
