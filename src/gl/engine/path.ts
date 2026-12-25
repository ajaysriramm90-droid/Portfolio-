import type { Vec3 } from './linear';

const CAPACITY = 4096;

/**
 * Builds the course of the thread out of straight legs, rounded routes and smooth curves,
 * then resamples it evenly by length so it can be drawn with a single progress value.
 */
export class Path {
  /** Arc length at every control point, in the order they were given. */
  readonly knots: number[] = [];
  /** xyz + radius factor, then normal.xyz + unused, `samples` texels each. */
  readonly texels: Float32Array;

  private readonly p = new Float32Array(CAPACITY * 3);
  private readonly l = new Float32Array(CAPACITY);
  private n = 0;

  constructor(readonly samples: number) {
    this.texels = new Float32Array(samples * 8);
  }

  get length(): number { return this.n ? this.l[this.n - 1] : 0; }

  reset(): this {
    this.n = 0;
    this.knots.length = 0;
    return this;
  }

  add(x: number, y: number, z: number): this {
    const { n, p, l } = this;
    if (n >= CAPACITY) return this;
    if (n) {
      const o = n * 3;
      const d = Math.hypot(x - p[o - 3], y - p[o - 2], z - p[o - 1]);
      if (d < 1e-4) return this;
      l[n] = l[n - 1] + d;
    } else l[0] = 0;
    p[n * 3] = x; p[n * 3 + 1] = y; p[n * 3 + 2] = z;
    this.n++;
    return this;
  }

  /** Smooth curve through every point (centripetal Catmull-Rom). */
  curve(points: readonly Vec3[], detail = 12): this {
    const at = (i: number): Vec3 => {
      if (i < 0) return mirror(points[0], points[1]);
      if (i >= points.length) return mirror(points[points.length - 1], points[points.length - 2]);
      return points[i];
    };
    this.add(...points[0]);
    this.knots.push(this.length);
    for (let i = 0; i < points.length - 1; i++) {
      const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
      const t01 = Math.sqrt(dist(a, b)) || 1e-3, t12 = Math.sqrt(dist(b, c)) || 1e-3, t23 = Math.sqrt(dist(c, d)) || 1e-3;
      const m1: Vec3 = [0, 0, 0], m2: Vec3 = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        m1[k] = c[k] - b[k] + t12 * ((b[k] - a[k]) / t01 - (c[k] - a[k]) / (t01 + t12));
        m2[k] = c[k] - b[k] + t12 * ((d[k] - c[k]) / t23 - (d[k] - b[k]) / (t12 + t23));
      }
      for (let s = 1; s <= detail; s++) {
        const t = s / detail, t2 = t * t, t3 = t2 * t;
        const h1 = 2 * t3 - 3 * t2 + 1, h2 = t3 - 2 * t2 + t, h3 = -2 * t3 + 3 * t2, h4 = t3 - t2;
        this.add(
          h1 * b[0] + h2 * m1[0] + h3 * c[0] + h4 * m2[0],
          h1 * b[1] + h2 * m1[1] + h3 * c[1] + h4 * m2[1],
          h1 * b[2] + h2 * m1[2] + h3 * c[2] + h4 * m2[2],
        );
      }
      this.knots.push(this.length);
    }
    return this;
  }

  /** Straight legs joined by round corners. */
  route(points: readonly Vec3[], radius: number, detail = 6): this {
    this.add(...points[0]);
    this.knots.push(this.length);
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[i - 1], b = points[i], c = points[i + 1];
      const ab = dist(a, b), bc = dist(b, c);
      const r = Math.min(radius, ab / 2, bc / 2);
      const p = towards(b, a, r / (ab || 1)), q = towards(b, c, r / (bc || 1));
      this.add(...p);
      for (let s = 1; s <= detail; s++) {
        const t = s / detail, u = 1 - t;
        this.add(
          u * u * p[0] + 2 * u * t * b[0] + t * t * q[0],
          u * u * p[1] + 2 * u * t * b[1] + t * t * q[1],
          u * u * p[2] + 2 * u * t * b[2] + t * t * q[2],
        );
        if (s === detail >> 1) this.knots.push(this.length);
      }
    }
    this.add(...points[points.length - 1]);
    this.knots.push(this.length);
    return this;
  }

  /** Point at an arc length. */
  at(length: number): Vec3 {
    const { l, p, n } = this;
    if (n < 2) return [0, 0, 0];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (l[mid] <= length) lo = mid; else hi = mid;
    }
    const f = Math.min(Math.max((length - l[lo]) / (l[hi] - l[lo] || 1), 0), 1);
    const a = lo * 3, b = hi * 3;
    return [p[a] + (p[b] - p[a]) * f, p[a + 1] + (p[b + 1] - p[a + 1]) * f, p[a + 2] + (p[b + 2] - p[a + 2]) * f];
  }

  /** Arc length where the path first drops below a height. */
  crossing(y: number): number {
    const { p, l, n } = this;
    for (let i = 1; i < n; i++) {
      const a = p[i * 3 - 2], b = p[i * 3 + 1];
      if (b <= y) return a <= y ? l[i - 1] : l[i - 1] + (l[i] - l[i - 1]) * ((a - y) / (a - b || 1));
    }
    return this.length;
  }

  /** Even resampling plus twist-free normals, written into `texels`. */
  bake(): void {
    const { p, l, n, samples, texels } = this;
    if (n < 2) return;
    const total = l[n - 1];
    let j = 0;
    for (let i = 0; i < samples; i++) {
      const want = (i / (samples - 1)) * total;
      while (j < n - 2 && l[j + 1] < want) j++;
      const f = Math.min((want - l[j]) / (l[j + 1] - l[j] || 1), 1);
      const a = j * 3, o = i * 4;
      texels[o] = p[a] + (p[a + 3] - p[a]) * f;
      texels[o + 1] = p[a + 1] + (p[a + 4] - p[a + 1]) * f;
      texels[o + 2] = p[a + 2] + (p[a + 5] - p[a + 2]) * f;
      texels[o + 3] = 1;
    }
    // Carry one normal along the path, removing its tangent part at each step.
    let nx = 0.36, ny = 0.1, nz = 0.93;
    for (let i = 0; i < samples; i++) {
      const a = Math.max(i - 1, 0) * 4, b = Math.min(i + 1, samples - 1) * 4;
      let tx = texels[b] - texels[a], ty = texels[b + 1] - texels[a + 1], tz = texels[b + 2] - texels[a + 2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      const dot = nx * tx + ny * ty + nz * tz;
      nx -= dot * tx; ny -= dot * ty; nz -= dot * tz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const o = (samples + i) * 4;
      texels[o] = nx; texels[o + 1] = ny; texels[o + 2] = nz; texels[o + 3] = 0;
    }
  }
}

const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mirror = (a: Vec3, b: Vec3): Vec3 => [2 * a[0] - b[0], 2 * a[1] - b[1], 2 * a[2] - b[2]];
const towards = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t,
];
