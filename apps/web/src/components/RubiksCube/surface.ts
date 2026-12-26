export const SIZE = 1024;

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
export const createSurface = () => {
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
  return data;
};
