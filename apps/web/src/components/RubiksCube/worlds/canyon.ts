import { MARCH, type World } from "./shader";

/** Desert canyons at sunset. The sand hasn't quite covered a bank vault. */
export const canyon: World = {
  tint: "vec3(1.0, 0.4, 0.08)",
  leak: {
    glow: "#ff8a1f",
  },
  code: `
  const int STEPS = 80;
  const float STRIDE = 0.65;
  const vec3 SUN = normalize(vec3(-0.34, 0.12, -1.0));

  float dunes(vec2 p) {
    float broad = fbm(p * vec2(0.4, 0.62) + 2.0, 2);
    float crest = 1.0 - abs(sin(p.y * 1.25 + p.x * 0.5 + broad * 5.0));
    return broad * 0.55 + crest * crest * 0.13 - 0.12;
  }
  /** Flat topped, with cliffs that drop in steps */
  float mesas(vec2 p) {
    float n = fbm(p * 0.34 + 11.3, 4);
    float open = smoothstep(0.5, 3.0, abs(p.x - sin(p.y * 0.35) * 0.9 + 0.35)) * smoothstep(-2.6, -5.0, p.y);
    // Worn into buttresses and gullies
    float d = n * open + (noise(p * 1.9) - 0.5) * 0.075 + (noise(p * 5.3) - 0.5) * 0.03;
    d = open > 0.02 ? d : 0.0;
    float cliff = smoothstep(0.3, 0.36, d) * 1.25 + smoothstep(0.42, 0.465, d) * 0.95 + smoothstep(0.53, 0.56, d) * 0.8;
    return cliff + (d > 0.3 ? noise(p * 3.0) * 0.1 : 0.0);
  }
  float ground(vec2 p) {
    return dunes(p) + mesas(p);
  }

  const vec2 VAULT = vec2(0.72, -2.9);
  vec3 toVault(vec3 p) {
    p -= vec3(VAULT.x, dunes(VAULT) + 0.06, VAULT.y);
    p.xz *= turn(-0.45);
    p.xy *= turn(0.2);
    p.yz *= turn(0.22);
    return p.xzy;
  }
  float vault(vec3 p) {
    vec3 q = toVault(p);
    float door = cylinder(q, 0.2, 0.03) - 0.006;
    float rim = max(abs(length(q.xz) - 0.17) - 0.012, abs(q.y) - 0.046);
    float wheel = max(abs(length(q.xz) - 0.075) - 0.008, abs(q.y - 0.065) - 0.008);
    vec2 spoke = abs(q.xz * turn(0.4));
    float spokes = max(min(spoke.x, spoke.y) - 0.006, max(length(q.xz) - 0.105, abs(q.y - 0.06) - 0.007));
    return min(min(door, rim), min(wheel, spokes));
  }

  float map(vec3 p) {
    float d = (p.y - ground(p.xz)) * 0.55;
    return p.z > -3.8 ? min(d, vault(p)) : d;
  }
  ${MARCH}

  float shadow(vec3 p) {
    float light = 1.0;
    float t = 0.05;
    for (int i = 0; i < 18; i++) {
      float d = p.y + SUN.y * t * 1.6 - ground(p.xz + SUN.xz * t);
      light = min(light, 5.0 * d / t + 0.4);
      t += 0.06 + t * 0.2;
      if (light < 0.0) break;
    }
    return clamp(light, 0.0, 1.0);
  }

  vec3 sky(vec3 ray) {
    float up = max(ray.y, 0.0);
    float sun = max(dot(ray, SUN), 0.0);
    vec3 color = mix(vec3(1.0, 0.36, 0.09), vec3(0.42, 0.13, 0.24), smoothstep(0.0, 0.26, up));
    color = mix(color, vec3(0.08, 0.05, 0.2), smoothstep(0.2, 0.65, up));
    color += vec3(1.0, 0.45, 0.1) * pow(sun, 9.0) * 0.5;
    float cloud = fbm(vec2(ray.x * 2.2, ray.y * 15.0) + vec2(time * 0.012, 3.0), 5);
    vec3 lit = mix(vec3(0.42, 0.1, 0.17), vec3(1.4, 0.5, 0.16), pow(sun, 4.0));
    color = mix(color, lit, smoothstep(0.44, 0.7, cloud) * 0.75);
    // A ringed giant and its moon, lit by the same sun
    vec2 at = (ray.xy / -ray.z - vec2(0.16, 0.19)) / 0.17;
    float disc = length(at);
    vec3 ball = vec3(at, sqrt(max(1.0 - disc * disc, 0.0)));
    float day = smoothstep(-0.15, 0.75, dot(ball, normalize(vec3(-0.75, -0.42, 0.3))));
    vec2 tilted = turn(0.42) * at;
    float bands = fbm(vec2(tilted.y * 5.0 + fbm(tilted * 2.0, 3) * 0.7, 2.0), 4);
    vec3 surface = mix(vec3(0.42, 0.09, 0.13), vec3(1.0, 0.5, 0.28), bands) * day;
    vec2 plane = tilted * vec2(1.0, 4.6);
    float ring = length(plane);
    float gaps = smoothstep(1.35, 1.42, ring) * smoothstep(2.25, 2.15, ring) * (0.35 + 0.65 * noise(vec2(ring * 16.0, 1.0)));
    gaps *= 1.0 - 0.8 * smoothstep(0.03, 0.0, abs(ring - 1.86));
    bool isBehind = tilted.y > 0.0 && disc < 1.0;
    float shown = smoothstep(1.0, 0.985, disc);
    color = mix(color, color * 0.3 + surface * 0.85, shown);
    if (!isBehind) color += vec3(1.0, 0.68, 0.45) * gaps * 0.55;
    vec2 moon = (ray.xy / -ray.z - vec2(-0.1, 0.3)) / 0.024;
    float moonlit = smoothstep(-0.1, 0.7, dot(vec3(moon, sqrt(max(1.0 - dot(moon, moon), 0.0))), normalize(vec3(-0.4, -0.7, 0.4))));
    color = mix(color, color * 0.6 + vec3(1.0, 0.8, 0.65) * moonlit, smoothstep(1.0, 0.9, length(moon)));
    vec2 star = ray.xy / -ray.z * 48.0;
    float bright = hash(floor(star));
    color += step(0.93, bright) * smoothstep(0.13, 0.0, length(fract(star) - 0.5)) * smoothstep(0.22, 0.6, up) * step(1.0, disc) * 0.9;
    return color + vec3(1.0, 0.78, 0.4) * smoothstep(0.9945, 0.9955, dot(ray, SUN)) * 2.2;
  }

  vec3 render(vec3 from, vec3 ray) {
    const float FAR = 28.0;
    float t = march(from, ray, FAR);
    vec3 color = sky(ray);
    vec3 p = from + ray * t;
    float sun = max(dot(ray, SUN), 0.0);
    if (t < FAR) {
      vec3 normal = getNormal(p, 0.006 + t * 0.0016);
      float light = shadow(p + normal * 0.02);
      vec3 base;
      float shine = 0.0;
      if (p.z > -3.8 && vault(p) < 0.005) {
        base = vec3(0.2, 0.2, 0.21);
        shine = pow(max(dot(reflect(ray, normal), SUN), 0.0), 14.0) * 2.0 + 0.12;
      } else if (mesas(p.xz) > 0.12) {
        // Bands of rock laid down over millions of years
        float level = p.y * 5.5 + fbm(p.xz * 0.7, 3) * 1.6;
        float band = noise(vec2(level * 1.6, 1.0));
        base = mix(vec3(0.3, 0.07, 0.03), vec3(0.72, 0.31, 0.13), band);
        base = mix(base, vec3(0.8, 0.52, 0.32), smoothstep(0.72, 0.85, noise(vec2(level * 0.7, 8.0))));
        base *= 0.65 + 0.6 * noise(vec2(p.x * 5.0 + p.z * 5.0, p.y * 1.2));
      } else {
        float ripple = sin(p.z * 62.0 + p.x * 14.0 + fbm(p.xz * 2.6, 3) * 16.0) * smoothstep(6.0, 1.5, t);
        normal = normalize(normal + vec3(0.0, 0.0, ripple * 0.17));
        base = vec3(0.72, 0.33, 0.13) * (0.9 + 0.15 * noise(p.xz * 60.0));
        shine = pow(max(dot(reflect(ray, normal), SUN), 0.0), 5.0) * 0.2;
      }
      float lit = max(dot(normal, normalize(SUN + vec3(0, 0.18, 0))), 0.0) * light;
      color = base * (vec3(1.0, 0.52, 0.2) * lit * 2.7 + vec3(0.24, 0.13, 0.3) * (0.45 + 0.5 * normal.y));
      color += vec3(1.0, 0.6, 0.25) * shine * (0.25 + light);
      float haze = 1.0 - exp(-pow(t * 0.062, 1.7));
      color = mix(color, mix(vec3(0.58, 0.19, 0.13), vec3(1.15, 0.46, 0.13), pow(sun, 5.0)), haze * 0.82);
    }
    // Sand blowing low over the ground
    float dust = 0.0;
    for (int i = 1; i <= 4; i++) {
      vec3 q = from + ray * min(t, 9.0) * float(i) / 4.0;
      float above = max(q.y - 0.2, 0.0);
      dust += exp(-above * 3.2) * smoothstep(0.42, 0.75, fbm(q.xz * vec2(0.5, 1.6) + vec2(-time * 0.55, 0.0), 3));
    }
    return mix(color, vec3(1.0, 0.48, 0.2) * (0.6 + sun * 0.5), (1.0 - exp(-dust * 0.35)) * 0.7);
  }`,
};
