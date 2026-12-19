/**
 * The dig world: 8 layer strips (160×40 at 1×), surface to core, with a band of dirt
 * between each. Depth is measured in 1× world pixels from the top.
 *
 * A layer's real art is used when web/src/assets/layers/lN.png exists (`npm run art`
 * writes the ones drawn as code; strips exported from Figma can be dropped in by hand).
 * Missing layers get a simple stand-in drawn from the layer's palette.
 */

export const STRIP_W = 160;
export const STRIP_H = 40;
export const DIRT_H = 6;
export const PITCH = STRIP_H + DIRT_H;
export const LAYER_COUNT = 8;
export const WORLD_H = LAYER_COUNT * PITCH - DIRT_H;
/** How long a digger takes to dig to its new depth (keep in step with styles.css). */
export const DIG_MS = 2400;
/** Where a digger stands before scoring anything. */
export const SURFACE_Y = 16;

export interface Layer {
  name: string;
  caption: string;
  /** Stand-in palette: sky/back (2), ground (2), accent. */
  colors: [string, string, string, string, string];
}

export const LAYERS: Layer[] = [
  {
    name: 'Terravalley',
    caption: 'Can we get a scrim?',
    colors: ['#141c3a', '#2a3f7a', '#1f4a3a', '#3f8a3a', '#bff3ff'],
  },
  {
    name: 'Potluck',
    caption: 'No girls allowed!',
    colors: ['#7cc6f0', '#bfe6fa', '#4f9e44', '#6fbe5a', '#3a7ad0'],
  },
  {
    name: 'Foodsgiving',
    caption: 'Did you fist the turkey?',
    colors: ['#5a3a24', '#e88a3a', '#8a5a34', '#a06a40', '#f2e6cc'],
  },
  {
    name: "Nick's pool",
    caption: 'Finally, some points!',
    colors: ['#3a2f6a', '#c06a8a', '#3f7a3a', '#5a9a4a', '#4ac0e0'],
  },
  {
    name: "Peter's Basement",
    caption: 'HAPPY BIRTHDAY PETER!!!!',
    colors: ['#24202a', '#3a3440', '#2f5a3a', '#1a2a4a', '#e06a2a'],
  },
  {
    name: "Noah's Basement",
    caption: 'Har har har har har',
    colors: ['#d8ccb0', '#e8dcc0', '#c8a878', '#b09060', '#c04ae0'],
  },
  {
    name: 'The Pee Corner',
    caption: "So you're not just takin the piss",
    colors: ['#0e1430', '#8a3a2a', '#3a6a2a', '#2a4a20', '#e0d040'],
  },
  {
    name: 'Ring of Fire',
    caption: 'Ring of Fire',
    colors: ['#5fb4e8', '#9fd4f2', '#5fae4e', '#3f8a3a', '#f5a020'],
  },
];

const files = import.meta.glob('../assets/layers/l*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

export const layerTop = (i: number) => i * PITCH;

/**
 * Feet position for a score. Layers 1-7 each span ringOfFireAt/7 points, so reaching
 * `ringOfFireAt` puts you at the top of the Ring of Fire; past it you sink into the core.
 */
export function depthOf(score: number, ringOfFireAt: number | null): number {
  if (!ringOfFireAt || score <= 0) return SURFACE_Y;
  const per = ringOfFireAt / (LAYER_COUNT - 1);
  const room = STRIP_H - 10; // keep feet inside the strip, not in the dirt
  if (score >= ringOfFireAt) {
    return layerTop(LAYER_COUNT - 1) + 6 + Math.min(1, (score - ringOfFireAt) / per) * (room - 6);
  }
  const i = Math.floor(score / per);
  const frac = (score - i * per) / per;
  return i === 0 ? SURFACE_Y + frac * (room - SURFACE_Y + 4) : layerTop(i) + 4 + frac * room;
}

/** Which layer (0-7) a depth is in. */
export const layerAt = (y: number) => Math.min(LAYER_COUNT - 1, Math.max(0, Math.floor(y / PITCH)));

// Small deterministic PRNG so stand-ins and dirt look the same every load.
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

const cache = new Map<string, string>();

function paint(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): string {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  draw(ctx);
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

/** True if the layer has real art (not a stand-in). */
export const hasArt = (i: number) => `../assets/layers/l${i + 1}.png` in files;

export function stripUrl(i: number): string {
  const real = files[`../assets/layers/l${i + 1}.png`];
  if (real) return real;
  const layer = LAYERS[i] ?? LAYERS[0]!;
  return paint(`strip${i}`, STRIP_W, STRIP_H, (ctx) => {
    const [back1, back2, ground1, ground2, accent] = layer.colors;
    const rand = rng(i * 7919 + 17);
    const horizon = 24;
    for (let y = 0; y < STRIP_H; y++) {
      for (let x = 0; x < STRIP_W; x++) {
        let color: string;
        if (y < horizon) {
          // Ordered dither from back1 (top) to back2 (horizon).
          const t = y / horizon;
          const bayer = [0, 0.5, 0.75, 0.25][(x % 2) + 2 * (y % 2)]!;
          color = t > bayer ? back2 : back1;
        } else {
          color = rand() < 0.18 ? ground2 : ground1;
        }
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    // A row of accent "things" on the horizon so each stand-in reads differently.
    ctx.fillStyle = accent;
    for (let x = 6 + Math.floor(rand() * 8); x < STRIP_W - 6; x += 14 + Math.floor(rand() * 16)) {
      const w = 3 + Math.floor(rand() * 5);
      const h = 2 + Math.floor(rand() * 6);
      ctx.fillRect(x, horizon - h, w, h);
    }
  });
}

/** The dirt band under layer i (i = 0..6), darker as you go down. */
export function dirtUrl(i: number): string {
  return paint(`dirt${i}`, STRIP_W, DIRT_H, (ctx) => {
    const rand = rng(i * 104729 + 3);
    const t = i / (LAYER_COUNT - 2);
    const base = mix([0x6a, 0x46, 0x2c], [0x2e, 0x1c, 0x16], t);
    const dark = mix([0x4a, 0x30, 0x1e], [0x1c, 0x10, 0x0c], t);
    const rock = mix([0x8a, 0x72, 0x58], [0x5a, 0x4a, 0x44], t);
    for (let y = 0; y < DIRT_H; y++) {
      for (let x = 0; x < STRIP_W; x++) {
        const r = rand();
        ctx.fillStyle = r < 0.08 ? rock : r < 0.3 || y === 0 || y === DIRT_H - 1 ? dark : base;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
}

function mix(a: number[], b: number[], t: number): string {
  const c = a.map((v, k) => Math.round(v + (b[k]! - v) * t));
  return `rgb(${c.join(',')})`;
}

/** Digger colors, handed out in join order. */
export const DIGGER_COLORS = [
  '#e0402a',
  '#3a7ad0',
  '#4fae5a',
  '#f5a020',
  '#9a5ad0',
  '#2ac0c0',
  '#f08aa0',
  '#e8e0d0',
  '#c0a030',
  '#6a6ae0',
  '#a0e060',
  '#d06a30',
];
