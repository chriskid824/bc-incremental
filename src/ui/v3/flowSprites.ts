/**
 * The sprites the talent web's light is drawn with (src/ui/v3/flowCanvas.ts), painted once per
 * colour when first used: each a white-hot core inside a coloured body inside a wide soft haze, so
 * that sprites added together read as light. Every pixel is computed here; there is no image file.
 */

/** How much white and how much of the sprite's colour a point gives, 0 up; sums past 1 clip. */
type Light = readonly [white: number, tint: number];

/** Where a pulse's head is along its sprite, 0 to 1. */
export const HEAD_AT = 0.8;
/** How far out the frame's corners and the ring are, of the sprite's half width. */
export const FRAME_RADIUS = 0.66;
export const RING_RADIUS = 0.8;
/** The side of a sky tile, in screen pixels. */
export const SKY_SIDE = 1024;

const bell = (x: number, width: number): number => Math.exp(-((x / width) ** 2));
/** A bell brought to 0 at 1, so a sprite shows no edge. */
const faded = (x: number, width: number): number => Math.max(0, bell(x, width) - bell(1, width));

/** A line of light at distance `d` from it, `core` wide at its white centre. */
const line = (d: number, core: number, haze: number): Light => [
  bell(d, core),
  0.85 * bell(d, core * 2.8) + haze * faded(Math.abs(d), 0.42),
];

/** How far (x, y) is outside a pointy-top hexagon of circumradius `r`; negative inside. */
function outsideHexagon(x: number, y: number, r: number): number {
  const half = Math.sqrt(3) / 2;
  const reach = Math.max(Math.abs(x), Math.abs(x / 2 + y * half), Math.abs(x / 2 - y * half));
  return reach - r * half;
}

/** A small seeded generator (mulberry32), so a page's sky and sparks are the same every time. */
export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Recipe {
  readonly width: number;
  readonly height: number;
  /** The light at (x, y), each -1 to 1. */
  readonly light: () => (x: number, y: number) => Light;
}

const RECIPES = {
  /** A beam's cross-section, stretched along its link. */
  beam: { width: 4, height: 128, light: () => (_x, y) => line(y, 0.05, 0.24) },
  /** A pulse running to the right: its head HEAD_AT of the way along, its tail a thread behind. */
  pulse: {
    width: 256,
    height: 64,
    light: () => (x, y) => {
      const along = (x + 1) / 2;
      const behind = along / HEAD_AT;
      const ahead = (along - HEAD_AT) / (1 - HEAD_AT);
      const strength = along < HEAD_AT ? behind ** 3 : (1 - ahead * ahead) ** 2;
      const d = y / (0.3 + 0.7 * Math.min(1, behind) ** 2);
      return [
        strength * 1.2 * bell(d, 0.085),
        strength * (0.6 * bell(d, 0.16) + 0.5 * faded(Math.min(1, Math.abs(d)), 0.5)),
      ];
    },
  },
  /** A round soft glow. */
  halo: { width: 128, height: 128, light: () => (x, y) => [0, faded(Math.hypot(x, y), 0.42)] },
  /** A white disc with a coloured rim of light. */
  flash: {
    width: 128,
    height: 128,
    light: () => (x, y) => {
      const d = Math.hypot(x, y);
      return [1.3 * bell(d, 0.3), 0.9 * faded(d, 0.5)];
    },
  },
  /** A pointy-top hexagon's outline of light, its corners FRAME_RADIUS out. */
  frame: {
    width: 192,
    height: 192,
    light: () => (x, y) => {
      const d = outsideHexagon(x, y, FRAME_RADIUS);
      const edge = 1 - Math.min(1, Math.max(0, Math.hypot(x, y) - 0.8) / 0.2);
      const [white, tint] = line(d, 0.022, 0);
      return [white * edge, (tint + 0.4 * bell(d, 0.13)) * edge];
    },
  },
  /** A ring of light, RING_RADIUS out, brighter inside than out. */
  ring: {
    width: 192,
    height: 192,
    light: () => (x, y) => {
      const d = Math.hypot(x, y) - RING_RADIUS;
      const [white, tint] = line(d, 0.016, 0);
      return [white, tint + 0.25 * bell(d, d < 0 ? 0.22 : 0.07)];
    },
  },
  /** A four-pointed star. */
  glint: {
    width: 64,
    height: 64,
    light: () => (x, y) => {
      const d = Math.hypot(x, y);
      const arm = (along: number, across: number): number =>
        Math.max(0, 1 - Math.abs(along)) ** 3 * bell(across, 0.05);
      return [arm(x, y) + arm(y, x) + 0.9 * bell(d, 0.1), 0.55 * faded(Math.min(1, d), 0.32)];
    },
  },
  /** Rays of uneven length from the middle: turned slowly, they read as light. */
  rays: {
    width: 256,
    height: 256,
    light: () => {
      const random = seeded(0x4a15);
      const steps = 720;
      const strength = new Float32Array(steps);
      const count = 22;
      const rays = Array.from({ length: count }, (_, i) => ({
        middle: ((i + 0.8 * random()) / count) * steps,
        width: (0.009 + 0.02 * random()) * steps,
        long: 0.42 + 0.58 * random(),
      }));
      const reach = new Float32Array(steps);
      for (let s = 0; s < steps; s++) {
        let sum = 0;
        let far = 0;
        for (const { middle, width, long } of rays) {
          const off = Math.abs(((s - middle + steps * 1.5) % steps) - steps / 2);
          const share = bell(off, width) * long;
          sum += share;
          far += share * long;
        }
        strength[s] = Math.min(1, sum);
        reach[s] = sum > 0.001 ? far / sum : 0.3;
      }
      return (x, y) => {
        const d = Math.hypot(x, y);
        const turn = (Math.atan2(y, x) / (2 * Math.PI) + 1) % 1;
        const step = Math.floor(turn * steps) % steps;
        const left = Math.max(0, 1 - d / (reach[step] as number));
        const ray = (strength[step] as number) * left ** 1.6;
        return [0.35 * ray * left, 0.9 * ray];
      };
    },
  },
  /** A cloud: soft wisps, thinning to nothing at its rim. */
  cloud: {
    width: 192,
    height: 192,
    light: () => {
      const wisps = noise(seeded(0xc10d));
      return (x, y) => {
        const wx = wisps(x + 7, y + 3, 3);
        const wy = wisps(x - 5, y + 11, 3);
        const sum = wisps(x + 1.1 * wx, y + 1.1 * wy, 4);
        return [0, Math.max(0, sum - 0.24) * 1.5 * faded(Math.hypot(x, y), 0.5)];
      };
    },
  },
} as const satisfies Record<string, Recipe>;

export type SpriteId = keyof typeof RECIPES;

/** Fractal value noise, 0 to 1: every octave turned, so its grid does not show. */
function noise(random: () => number): (x: number, y: number, octaves: number) => number {
  const cells = 32;
  const grid = new Float32Array(cells * cells).map(() => random());
  const at = (i: number, j: number): number =>
    grid[(((j % cells) + cells) % cells) * cells + (((i % cells) + cells) % cells)] as number;
  const smooth = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y, octaves) => {
    let sum = 0;
    let size = 0.5;
    let px = x * 1.7 + 9.3;
    let py = y * 1.7 + 4.1;
    for (let octave = 0; octave < octaves; octave++) {
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      const fx = smooth(px - x0);
      const fy = smooth(py - y0);
      const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
      const low = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
      sum += size * (top + (low - top) * fy);
      size /= 2;
      const turned = px * 1.6 - py * 1.2 + 3.7;
      py = px * 1.2 + py * 1.6 + 1.9;
      px = turned;
    }
    return sum;
  };
}

/** Each recipe's light, worked out once: its white and tint per pixel, for any colour. */
const plates = new Map<SpriteId, Float32Array>();
const sprites = new Map<string, HTMLCanvasElement>();

function plateOf(id: SpriteId): Float32Array {
  let plate = plates.get(id);
  if (plate === undefined) {
    const { width, height, light } = RECIPES[id];
    const at = light();
    plate = new Float32Array(width * height * 2);
    let i = 0;
    for (let row = 0; row < height; row++) {
      for (let column = 0; column < width; column++) {
        const [white, tint] = at(((column + 0.5) / width) * 2 - 1, ((row + 0.5) / height) * 2 - 1);
        plate[i++] = white;
        plate[i++] = tint;
      }
    }
    plates.set(id, plate);
  }
  return plate;
}

/** The sprite `id` in `color` (`#rrggbb`), painted on its first use and kept for the page's life. */
export function sprite(doc: Document, id: SpriteId, color: string): HTMLCanvasElement {
  const key = id + color;
  const kept = sprites.get(key);
  if (kept !== undefined) return kept;
  const { width, height } = RECIPES[id];
  const canvas = doc.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  sprites.set(key, canvas);
  const ctx = canvas.getContext('2d');
  if (ctx === null) return canvas;
  const image = ctx.createImageData(width, height);
  const { data } = image;
  const plate = plateOf(id);
  const v = Number.parseInt(color.slice(1), 16);
  const [r, g, b] = [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
  for (let i = 0; i < width * height; i++) {
    const white = plate[i * 2] as number;
    const tint = plate[i * 2 + 1] as number;
    const red = Math.min(1, white + tint * r);
    const green = Math.min(1, white + tint * g);
    const blue = Math.min(1, white + tint * b);
    const alpha = Math.max(red, green, blue);
    if (alpha <= 0) continue;
    data[i * 4] = (red / alpha) * 255;
    data[i * 4 + 1] = (green / alpha) * 255;
    data[i * 4 + 2] = (blue / alpha) * 255;
    data[i * 4 + 3] = alpha * 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

let sky: HTMLCanvasElement | null = null;

/** A tile of stars: most of them specks, a few with the four thin points of a bright one. */
export function skyTile(doc: Document): HTMLCanvasElement {
  if (sky !== null) return sky;
  const canvas = doc.createElement('canvas');
  canvas.width = SKY_SIDE;
  canvas.height = SKY_SIDE;
  sky = canvas;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return canvas;
  const random = seeded(0x57a2);
  const tones = ['#ffffff', '#cfd8ff', '#ffe9d0', '#b9c8ff'];
  // Clear of the tile's edge, so none is cut in two.
  const place = (margin: number): number => margin + random() * (SKY_SIDE - 2 * margin);
  for (let i = 0; i < 260; i++) {
    const size = 0.4 + 0.9 * random() ** 3;
    ctx.globalAlpha = 0.12 + 0.5 * random() ** 2;
    ctx.fillStyle = tones[Math.floor(random() * tones.length)] as string;
    ctx.beginPath();
    ctx.arc(place(2), place(2), size, 0, Math.PI * 2);
    ctx.fill();
  }
  const star = sprite(doc, 'glint', '#9fb4ff');
  for (let i = 0; i < 9; i++) {
    const size = 12 + 16 * random();
    ctx.globalAlpha = 0.18 + 0.3 * random();
    ctx.drawImage(star, place(20) - size / 2, place(20) - size / 2, size, size);
  }
  return canvas;
}
