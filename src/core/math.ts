export const TAU = Math.PI * 2;

export const clamp = (v: number, min = 0, max = 1): number => (v < min ? min : v > max ? max : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Progress of `p` through the window [a, b], clamped to 0..1. */
export const seg = (p: number, a: number, b: number): number => clamp((p - a) / (b - a));

/** Same window, for item `i` of `n`, with starts spread over `spread` of the window. */
export const stagger = (p: number, i: number, n: number, spread = 0.6): number => {
  const start = n > 1 ? (i / (n - 1)) * spread : 0;
  return clamp((p - start) / (1 - spread));
};

export const easeOut = (t: number): number => 1 - (1 - t) ** 3;
export const easeInOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const smooth = (t: number): number => t * t * (3 - 2 * t);
export const backOut = (t: number, k = 1.5): number => 1 + (k + 1) * (t - 1) ** 3 + k * (t - 1) ** 2;

/** 0 -> 1 -> 0 hump, peaking in the middle of the window. */
export const hump = (t: number): number => Math.sin(clamp(t) * Math.PI);

/** Falls like a dropped weight and settles after one small bounce. */
export const drop = (t: number): number => {
  if (t < 0.7) return (t / 0.7) ** 2;
  const u = (t - 0.85) / 0.15;
  return 1 - 0.06 * (1 - u * u);
};

/** Piecewise value through [progress, value] stops, eased between each pair. */
export const keys = (
  p: number,
  stops: readonly (readonly [number, number])[],
  ease: (t: number) => number = smooth,
): number => {
  if (p <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [b, vb] = stops[i];
    if (p <= b) {
      const [a, va] = stops[i - 1];
      return lerp(va, vb, ease((p - a) / (b - a || 1)));
    }
  }
  return stops[stops.length - 1][1];
};

/** Small deterministic random generator, so every scene looks the same on every visit. */
export const random = (seed: number): (() => number) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
