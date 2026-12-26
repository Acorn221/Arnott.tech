import { MARCH, type World } from "./shader";

/** A stormy sea at night, with a lighthouse. Somewhere in it, a letter in a bottle. */
export const ocean: World = {
  tint: "vec3(0.1, 0.35, 1.0)",
  leak: {
    glow: "#1f7dff",
    // Flares as the lighthouse beam swings past, in time with `facing` below
    flicker: (time) => 0.85 + 1.5 * Math.cos(time * 0.75 - 1.745) ** 40,
  },
  code: `
  const int STEPS = 70;
  const float STRIDE = 0.75;
  const vec3 LIGHTHOUSE = vec3(1.5, 0.0, -8.5);
  const vec3 LAMP = vec3(1.5, 2.32, -8.5);
  const vec3 MOON = normalize(vec3(-0.32, 0.2, -1.0));

  float waves(vec2 p, int octaves) {
    float height = 0.0;
    float size = 0.2;
    float scale = 0.85;
    vec2 q = p;
    for (int i = 0; i < octaves; i++) {
      float drift = time * (0.55 + float(i) * 0.22);
      q = TWIST * q;
      float n = noise(q * scale + vec2(drift, drift * 0.4));
      float crest = 1.0 - abs(2.0 * n - 1.0);
      height += crest * crest * size;
      size *= 0.46;
      scale *= 1.95;
    }
    return height;
  }

  float rocks(vec3 p) {
    vec3 q = p - LIGHTHOUSE;
    float bumps = noise(p.xz * 2.4 + p.y * 1.7) * 0.4 + noise(p.zx * 6.0 + p.y * 4.0) * 0.12;
    return (length(q * vec3(0.62, 1.25, 0.8)) - 0.85 - bumps + 0.2) * 0.6;
  }
  float tower(vec3 p) {
    vec3 q = p - LIGHTHOUSE;
    float width = 0.2 - (q.y - 1.0) * 0.055;
    float d = cylinder(q - vec3(0, 1.4, 0), width, 0.75);
    d = min(d, cylinder(q - vec3(0, 2.16, 0), 0.23, 0.025));
    return min(d, max(length(q - vec3(0, 2.42, 0)) - 0.16, 2.44 - q.y));
  }

  /** Something enormous, further out */
  float tentacles(vec3 p) {
    p -= vec3(-2.3, 0.0, -13.0);
    float room = length(p.xz) - 3.6;
    if (room > 1.0) return room;
    float d = 9.0;
    for (int i = 0; i < 5; i++) {
      float n = float(i);
      float height = (2.1 + hash(vec2(n, 5.0)) * 2.0) * (0.72 + 0.28 * sin(time * 0.17 + n * 2.0));
      float y = max(p.y, 0.0) / height;
      float side = i % 2 == 0 ? 1.0 : -1.0;
      vec2 at = vec2(n * 1.05 - 2.1, (hash(vec2(n, 6.0)) - 0.5) * 2.4);
      at.x += sin(y * 3.2 - time * 0.45 + n * 1.9) * 0.42 * y + side * y * y * y * 0.95;
      at.y += cos(y * 2.6 - time * 0.35 + n) * 0.35 * y;
      float width = 0.33 * (1.0 - y * 0.93) + 0.012;
      d = min(d, max(length(p.xz - at) - width, p.y - height));
    }
    return d * 0.5;
  }

  vec3 bottleAt() {
    vec2 at = vec2(-0.62 + sin(time * 0.13) * 0.12, -2.5);
    return vec3(at.x, waves(at, 3) + 0.02, at.y);
  }
  vec3 toBottle(vec3 p) {
    p -= bottleAt();
    p.xy *= turn(0.95 + sin(time * 1.1) * 0.22);
    p.yz *= turn(sin(time * 0.8) * 0.2);
    return p;
  }
  float bottle(vec3 p) {
    vec3 q = toBottle(p);
    float body = cylinder(q, 0.045, 0.085) - 0.012;
    return blend(body, cylinder(q - vec3(0, 0.15, 0), 0.016, 0.045), 0.04);
  }

  float map(vec3 p) {
    float d = p.y > 0.6 ? p.y - 0.42 : (p.y - waves(p.xz, 4)) * 0.7;
    if (p.z < -6.0) d = min(min(d, tentacles(p)), min(rocks(p), tower(p)));
    if (p.z > -3.2) d = min(d, bottle(p));
    return d;
  }
  ${MARCH}

  float flash() {
    float n = floor(time * 0.23);
    float t = fract(time * 0.23) * 4.35;
    return step(0.3, hash(vec2(n, 4.0))) * exp(-t * 7.0) * (0.6 + 0.4 * sin(t * 70.0));
  }

  vec3 sky(vec3 ray) {
    float up = max(ray.y, 0.0);
    vec3 color = mix(vec3(0.05, 0.12, 0.2), vec3(0.006, 0.014, 0.04), smoothstep(0.0, 0.4, up));
    vec2 at = ray.xz / (up + 0.13);
    float cloud = fbm(at * 0.75 + vec2(time * 0.05, 0.0), 5);
    float thick = smoothstep(0.34, 0.72, cloud);
    float moon = dot(ray, MOON);
    float halo = exp((moon - 1.0) * 60.0);
    color += vec3(0.75, 0.85, 1.0) * smoothstep(0.9983, 0.9987, moon) * 1.6 * (1.0 - thick * 0.75);
    color += vec3(0.25, 0.4, 0.62) * halo * 0.55;
    vec3 lit = vec3(0.02, 0.035, 0.06) + vec3(0.2, 0.3, 0.45) * halo * (1.0 - thick * 0.6);
    lit += vec3(0.6, 0.65, 1.0) * flash() * exp(-abs(at.x - 1.2) * 0.8) * (1.2 - thick);
    color = mix(color, lit, thick * 0.88);
    vec2 bolt = ray.xy / -ray.z;
    float strike = floor(time * 0.23);
    float path = bolt.x + 0.18 + hash(vec2(strike, 7.0)) * 0.3 - (fbm(vec2(bolt.y * 9.0, strike), 5) - 0.48) * 0.42;
    float branch = path + (bolt.y - 0.22) * 0.7 + (fbm(vec2(bolt.y * 14.0, strike + 3.0), 4) - 0.47) * 0.2;
    float shape = 0.0016 / (abs(path) + 0.0012) + 0.0007 / (abs(branch) + 0.001) * step(bolt.y, 0.22);
    return color + vec3(0.75, 0.8, 1.0) * shape * flash() * 1.6 * step(0.0, ray.y);
  }

  /** How much of the sweeping beam a ray passes through */
  float beam(vec3 from, vec3 ray, float far) {
    float angle = time * 0.75;
    float sum = 0.0;
    for (int side = 0; side < 2; side++) {
      vec3 along = vec3(cos(angle), -0.035, sin(angle));
      vec3 gap = from - LAMP;
      float b = dot(ray, along);
      float s = 1.0 - b * b + 0.0005;
      float onBeam = max((dot(along, gap) - b * dot(ray, gap)) / s, 0.0);
      float onRay = clamp(dot(LAMP + along * onBeam - from, ray), 0.0, far);
      float away = length(from + ray * onRay - LAMP - along * onBeam);
      float width = 0.035 + onBeam * 0.055;
      sum += exp(-away * away / (width * width)) / (1.0 + onBeam * 0.3) *
        min(1.0 / sqrt(s), 2.0) * smoothstep(0.03, 0.4, s) * smoothstep(0.0, 0.25, onBeam);
      angle += 3.14159;
    }
    return sum;
  }

  /** How directly the lamp is pointing at someone, from either side as it turns */
  float facing(vec3 toLamp) {
    vec2 along = vec2(cos(time * 0.75), sin(time * 0.75));
    return abs(dot(along, normalize(toLamp.xz)));
  }

  /** Too bright to look at, for the moment it points straight here */
  vec3 dazzle(vec3 toLamp, vec3 ray, float turned) {
    vec2 off = ray.xy / max(-ray.z, 0.05) - toLamp.xy / -toLamp.z;
    float away = length(off);
    float swell = pow(turned, 40.0);
    float peak = pow(turned, 260.0);
    float angle = atan(off.y, off.x);
    float spikes = pow(abs(cos(angle * 3.0 + 0.4)), 24.0) + 0.6 * pow(abs(cos(angle * 4.0 - 0.7)), 40.0);
    vec3 light = vec3(1.0, 0.84, 0.56) * exp(-away * 21.0) * (swell * 4.0 + peak * 13.0);
    light += vec3(1.0, 0.68, 0.32) * exp(-away * 5.0) * (swell * 0.3 + peak * 0.6);
    light += vec3(1.0, 0.8, 0.5) * spikes * exp(-away * 5.0) * (swell * 0.25 + peak * 1.0);
    // Smeared sideways, as a lens would
    light += vec3(0.65, 0.82, 1.0) * exp(-abs(off.y) * 75.0 - abs(off.x) * 2.2) * (swell * 0.3 + peak * 1.1);
    return light + vec3(1.0, 0.8, 0.55) * peak * 0.04;
  }

  vec3 render(vec3 from, vec3 ray) {
    vec3 toLamp = LAMP - from;
    float turned = facing(toLamp);
    const float FAR = 34.0;
    float t = march(from, ray, FAR);
    vec3 haze = mix(vec3(0.03, 0.075, 0.125), vec3(0.16, 0.25, 0.36), exp((dot(ray, MOON) - 1.0) * 22.0) * 0.6);
    vec3 color = sky(ray);
    vec3 p = from + ray * t;
    if (t < FAR) {
      if (p.z > -3.2 && bottle(p) < 0.006) {
        vec3 q = toBottle(p);
        vec3 normal = getNormal(p, 0.002);
        float paper = smoothstep(0.04, 0.03, abs(q.x)) * smoothstep(0.07, 0.06, abs(q.y));
        color = mix(vec3(0.04, 0.16, 0.1), vec3(1.5, 0.85, 0.36), paper);
        color += sky(reflect(ray, normal)) * 0.8 + pow(1.0 - abs(dot(normal, ray)), 3.0) * vec3(0.3, 0.5, 0.45);
      } else if (p.z < -8.0 && tentacles(p) < 0.03) {
        vec3 normal = getNormal(p, 0.02);
        float rim = pow(1.0 - max(dot(normal, -ray), 0.0), 2.0);
        color = vec3(0.012, 0.02, 0.03) + vec3(0.18, 0.3, 0.42) * rim * 0.55;
        color += vec3(0.5, 0.65, 0.8) * pow(max(dot(reflect(ray, normal), MOON), 0.0), 12.0) * 0.5;
        color += vec3(0.5, 0.6, 0.9) * flash() * (0.3 + rim);
      } else if (p.z < -6.0 && min(rocks(p), tower(p)) < 0.03) {
        vec3 normal = getNormal(p, 0.01);
        float light = max(dot(normal, MOON), 0.0) * 0.4 + 0.16 + pow(1.0 - max(dot(normal, -ray), 0.0), 3.0) * 0.5;
        bool isTower = tower(p) < rocks(p);
        float stripe = step(0.5, fract((p.y - 0.65) * 1.67));
        vec3 paint = p.y > 2.12 ? vec3(0.3, 0.03, 0.03) : mix(vec3(0.75), vec3(0.5, 0.03, 0.03), stripe);
        color = (isTower ? paint : vec3(0.06, 0.065, 0.075)) * light * vec3(0.55, 0.75, 1.0);
        float wash = smoothstep(0.55, 0.1, p.y + noise(p.xz * 5.0 + time) * 0.3);
        if (!isTower) color = mix(color, vec3(0.3, 0.38, 0.45), wash * 0.7);
      } else {
        float e = 0.004 + t * 0.0025;
        float height = waves(p.xz, 6);
        vec3 normal = normalize(vec3(
          height - waves(p.xz + vec2(e, 0), 6), e, height - waves(p.xz + vec2(0, e), 6)
        ));
        normal = normalize(mix(normal, vec3(0, 1, 0), smoothstep(6.0, 30.0, t) * 0.7));
        float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(normal, -ray), 0.0), 5.0);
        vec3 mirror = reflect(ray, normal);
        mirror.y = abs(mirror.y);
        // Light comes through the thin tops of waves
        float thin = smoothstep(0.12, 0.42, height);
        vec3 deep = mix(vec3(0.002, 0.015, 0.03), vec3(0.01, 0.13, 0.15), thin);
        color = mix(deep, sky(mirror), fresnel);
        color += vec3(0.7, 0.85, 1.0) * pow(max(dot(mirror, MOON), 0.0), 90.0) * 1.1;
        float lace = fbm(p.xz * 7.0 + vec2(time * 0.3, 0.0), 3);
        float foam = smoothstep(0.25, 0.44, height) * smoothstep(0.36, 0.62, lace);
        float shore = exp(-max(length((p.xz - LIGHTHOUSE.xz) * vec2(0.62, 0.8)) - 0.95, 0.0) * 4.0);
        foam = max(foam, shore * smoothstep(0.3, 0.55, lace));
        color = mix(color, vec3(0.32, 0.44, 0.52), foam * 0.75);
        vec3 lamp = LAMP - p;
        float glint = max(dot(mirror, normalize(lamp)), 0.0);
        float lit = pow(facing(lamp), 60.0);
        color += vec3(1.0, 0.75, 0.4) * (pow(glint, 60.0) * (0.8 + lit * 4.0) + pow(glint, 9.0) * lit * 0.25);
        color += vec3(1.0, 0.55, 0.2) * 0.012 / (0.012 + dot(p - bottleAt(), p - bottleAt())) * 0.35;
      }
      color = mix(color, haze, 1.0 - exp(-pow(t * 0.045, 1.7)));
    }
    color += vec3(1.0, 0.82, 0.5) * beam(from, ray, t) * 0.55;
    color += vec3(1.0, 0.8, 0.5) * glow(from, ray, LAMP, t + 0.3, 0.09) * 2.0;
    color += dazzle(toLamp, ray, turned);
    color += vec3(0.35, 0.42, 0.6) * flash() * 0.2;

    for (int i = 0; i < 3; i++) {
      float n = float(i);
      vec2 at = (from.xy + ray.xy / -ray.z * (1.0 + n * 1.6)) * vec2(26.0, 2.2) / (1.0 + n * 0.5);
      at.x += at.y * 1.6;
      at.y += time * (13.0 - n * 2.0);
      float drop = hash(floor(at) + n * 31.0);
      float streak = smoothstep(0.5, 0.0, abs(fract(at.x) - 0.5)) * smoothstep(0.0, 0.7, fract(at.y));
      color += vec3(0.4, 0.5, 0.6) * step(0.9, drop) * streak * 0.075;
    }
    return color;
  }`,
};
