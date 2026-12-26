import { MARCH, type World } from "./shader";

/** Golden fields from the air, with balloons drifting over. One of them is from a birthday party. */
export const farmland: World = {
  tint: "vec3(1.0, 0.72, 0.12)",
  isAerial: true,
  leak: {
    glow: "#ffc21f",
  },
  code: `
  const int STEPS = 70;
  const float STRIDE = 0.8;
  const vec3 SUN = normalize(vec3(0.75, 0.5, -0.35));
  const vec2 CIRCLE = vec2(0.12, -1.75);

  float hills(vec2 p) {
    return fbm(p * 0.3 + 4.0, 3) * 1.1;
  }
  float roadAt(float x) {
    return -3.35 + sin(x * 0.7) * 0.35 + sin(x * 1.7) * 0.12;
  }
  /** Fields are uneven rectangles. Returns distance to the hedge, and which field. */
  vec2 fields(vec2 p) {
    p = turn(0.35) * p + (vec2(noise(p * 0.6), noise(p * 0.6 + 5.0)) - 0.5) * 0.5;
    float row = floor(p.y / 1.15);
    float shift = hash(vec2(row, 2.0)) * 1.7;
    float column = floor((p.x + shift) / 1.6);
    vec2 inside = vec2(fract((p.x + shift) / 1.6) * 1.6, fract(p.y / 1.15) * 1.15);
    vec2 toEdge = min(inside, vec2(1.6, 1.15) - inside);
    return vec2(min(toEdge.x, toEdge.y), hash(vec2(row, column) + 0.7));
  }
  float bushes(vec3 p, float height) {
    const float CELL = 0.13;
    vec2 id = floor(p.xz / CELL);
    vec2 middle = (id + 0.5) * CELL;
    vec2 random = hash2(id);
    bool isHedge = fields(middle).x < 0.055 && random.x > 0.25;
    if (!isHedge || length(middle - CIRCLE) < 1.02 || abs(middle.y - roadAt(middle.x)) < 0.14) return 0.07;
    return length(p - vec3(middle.x, height + 0.025, middle.y)) - 0.035 - random.y * 0.03;
  }

  vec3 balloonAt(int i) {
    float n = float(i);
    vec2 drift = vec2(sin(time * 0.07 + n * 2.1) * 0.35, cos(time * 0.06 + n * 1.3) * 0.25);
    vec3 at = i == 0 ? vec3(-0.75, 2.5, -1.5) : i == 1 ? vec3(0.85, 1.9, -2.7) : i == 2 ? vec3(-0.2, 1.6, -4.0) : vec3(0.42, 3.0, -0.95);
    return at + vec3(drift.x, sin(time * 0.3 + n) * 0.08, drift.y);
  }
  /** The last is a party balloon, and much smaller */
  float balloon(vec3 p, int i) {
    vec3 q = p - balloonAt(i);
    if (i == 3) {
      float skin = length(q * vec3(1.0, 0.85, 1.0)) - 0.075;
      float knot = length(q + vec3(0, 0.094, 0)) - 0.011;
      vec2 string = q.xz - vec2(sin(q.y * 22.0 + time) * 0.008, 0.0);
      return min(min(skin, knot), max(length(string) - 0.0025, abs(q.y + 0.24) - 0.15));
    }
    float taper = 1.0 + max(-q.y, 0.0) * 1.1;
    float skin = (length(q * vec3(taper, 0.92, taper)) - 0.3) * 0.7;
    return min(skin, box(q + vec3(0, 0.47, 0), vec3(0.045, 0.035, 0.045), 0.008));
  }
  float balloons(vec3 p) {
    float d = 9.0;
    for (int i = 0; i < 4; i++) d = min(d, balloon(p, i));
    return d;
  }

  float map(vec3 p) {
    float height = hills(p.xz);
    float d = (p.y - height) * 0.85;
    if (d < 0.2) d = min(d, bushes(p, height));
    else d -= 0.1;
    return min(d, balloons(p));
  }
  ${MARCH}

  /** Flattened overnight. Nobody saw anything. */
  float cropCircle(vec2 p) {
    p -= CIRCLE;
    float r = length(p);
    if (r > 1.0) return 0.0;
    float angle = atan(p.y, p.x);
    float line = min(abs(r - 0.6) - 0.028, abs(r - 0.36) - 0.02);
    line = min(line, r - 0.11);
    float slice = 6.28318 / 6.0;
    float near = (fract(angle / slice) - 0.5) * slice;
    vec2 q = r * vec2(cos(near), sin(near));
    line = min(line, abs(length(q - vec2(0.6, 0.0)) - 0.13) - 0.02);
    line = min(line, length(q - vec2(0.6, 0.0)) - 0.055);
    line = min(line, length(q - vec2(0.83, 0.0)) - 0.042);
    line = min(line, max(abs(q.y) - 0.013, abs(q.x - 0.23) - 0.13));
    // Woven arms between the rings
    float arm = abs(sin(angle * 3.0 + r * 13.0)) * r / 3.0 - 0.013;
    line = min(line, max(arm, abs(r - 0.48) - 0.12));
    return smoothstep(0.008, -0.006, line);
  }

  vec3 render(vec3 from, vec3 ray) {
    const float FAR = 24.0;
    float t = march(from, ray, FAR);
    vec3 p = from + ray * t;
    vec3 normal = getNormal(p, 0.004 + t * 0.0005);
    float lit = max(dot(normal, SUN), 0.0);
    vec3 color;
    if (balloons(p) < 0.008) {
      int which = 0;
      float nearest = 9.0;
      for (int i = 0; i < 4; i++) {
        float d = balloon(p, i);
        if (d < nearest) which = i;
        nearest = min(nearest, d);
      }
      vec3 q = p - balloonAt(which);
      if (which == 3) {
        vec3 skin = q.y < -0.1 ? vec3(0.8) : vec3(0.9, 0.03, 0.16);
        color = skin * (lit * 1.5 + 0.35) + pow(max(dot(reflect(ray, normal), SUN), 0.0), 40.0);
      } else {
        float gore = floor(atan(q.x, q.z) / 6.28318 * 16.0 + 8.0);
        vec3 first = which == 0 ? vec3(0.8, 0.06, 0.04) : which == 1 ? vec3(0.03, 0.3, 0.5) : vec3(0.45, 0.07, 0.4);
        vec3 second = which == 1 ? vec3(0.95, 0.9, 0.8) : vec3(1.0, 0.6, 0.08);
        color = mix(first, second, mod(gore, 2.0));
        if (abs(q.y - 0.03) < 0.035) color = vec3(0.95, 0.9, 0.8);
        if (q.y < -0.4) color = vec3(0.2, 0.09, 0.03);
        color *= vec3(1.0, 0.85, 0.6) * lit * 1.6 + vec3(0.3, 0.33, 0.42);
      }
    } else {
      vec2 field = fields(p.xz);
      bool isCircled = length(p.xz - CIRCLE) < 0.98;
      if (isCircled) field = vec2(1.0, 0.3);
      float height = hills(p.xz);
      float gust = fbm(p.xz * vec2(1.1, 1.8) + vec2(-time * 0.42, time * 0.12), 3);
      gust = smoothstep(0.32, 0.62, gust);
      if (p.y > height + 0.012) {
        color = mix(vec3(0.03, 0.075, 0.015), vec3(0.1, 0.13, 0.02), hash(floor(p.xz / 0.13)));
      } else {
        float angle = floor(field.y * 7.0) * 0.55;
        vec2 rows = turn(angle) * p.xz;
        float furrow = sin(rows.x * 85.0) * 0.5 + 0.5;
        if (field.y < 0.72) {
          color = mix(vec3(0.52, 0.27, 0.035), vec3(0.98, 0.64, 0.13), gust * 0.75 + furrow * 0.2);
          color *= 0.85 + 0.3 * noise(p.xz * vec2(70.0, 45.0));
        } else if (field.y < 0.8) {
          color = mix(vec3(0.2, 0.21, 0.025), vec3(0.42, 0.4, 0.05), furrow * 0.6 + gust * 0.3);
        } else if (field.y < 0.88) {
          color = mix(vec3(0.17, 0.08, 0.035), vec3(0.3, 0.16, 0.07), furrow);
        } else {
          // Sunflowers
          vec2 at = rows * 30.0;
          vec2 spot = fract(at) - 0.5 - (hash2(floor(at)) - 0.5) * 0.4;
          color = mix(vec3(0.09, 0.15, 0.02), vec3(1.0, 0.6, 0.02), smoothstep(0.4, 0.28, length(spot)));
          color = mix(color, vec3(0.13, 0.05, 0.01), smoothstep(0.16, 0.08, length(spot)));
        }
        color = mix(color, vec3(0.1, 0.13, 0.025), smoothstep(0.05, 0.03, field.x));
        float pressed = cropCircle(p.xz);
        color = mix(color, vec3(0.2, 0.075, 0.006) * (0.75 + 0.5 * noise(p.xz * 60.0)), pressed);
        color += vec3(0.35, 1.0, 0.75) * pressed * (0.1 + 0.09 * sin(time * 0.9 - length(p.xz - CIRCLE) * 7.0));
        float road = abs(p.z - roadAt(p.x));
        color = mix(color, vec3(0.55, 0.42, 0.27) * (1.0 - 0.3 * smoothstep(0.02, 0.0, abs(road - 0.03))), smoothstep(0.075, 0.06, road));
      }
      float shade = 1.0;
      for (int i = 0; i < 3; i++) {
        vec3 toCenter = balloonAt(i) - p;
        float along = dot(toCenter, SUN);
        shade *= mix(0.35, 1.0, smoothstep(0.24, 0.33, length(toCenter - SUN * along)));
      }
      float cloud = smoothstep(0.5, 0.66, fbm(p.xz * 0.35 + time * 0.03, 4));
      shade *= 1.0 - cloud * 0.5;
      color *= vec3(1.0, 0.83, 0.55) * lit * 1.75 * shade + vec3(0.17, 0.2, 0.3);
    }
    color = mix(color, vec3(0.95, 0.66, 0.34), (1.0 - exp(-pow(max(t - 3.5, 0.0) * 0.1, 1.7))) * 0.8);
    // Wisps of cloud just below us
    vec3 q = from + ray * ((from.y - 3.9) / -ray.y);
    float wisp = smoothstep(0.52, 0.85, fbm(q.xz * vec2(0.8, 1.5) + vec2(time * 0.05, 2.0), 5));
    wisp *= smoothstep(0.5, 1.5, length(p.xz - CIRCLE));
    return mix(color, vec3(1.0, 0.88, 0.7), wisp * 0.6);
  }`,
};
