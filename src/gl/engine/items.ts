import type { Color } from './palette';

/** A moving origin (position, turn around Y, scale) that items can be attached to. */
export class Frame {
  x = 0; y = 0; z = 0;
  yaw = 0;
  scale = 1;
}

/** Surface finishes understood by the solid shader. */
export const MATTE = 0;
export const GLOSS = 1;
export const RIBBED = 2; // corrugated sides, for shipping containers

/** One instance of a mesh. Scenes mutate these fields every frame; nothing is allocated. */
export class Item {
  x = 0; y = 0; z = 0;
  bevel = 0.04;
  qx = 0; qy = 0; qz = 0; qw = 1;
  w = 1; h = 1; d = 1;
  glow = 0;
  r = 1; g = 1; b = 1;
  finish = MATTE;

  constructor(public frame: Frame | null = null) {}

  at(x: number, y: number, z: number): this {
    this.x = x; this.y = y; this.z = z;
    return this;
  }

  size(w: number, h: number, d: number, bevel = this.bevel): this {
    this.w = w; this.h = h; this.d = d; this.bevel = bevel;
    return this;
  }

  /** Uniform size around a base size, handy for pop-in. */
  grow(w: number, h: number, d: number, t: number): this {
    this.w = w * t; this.h = h * t; this.d = d * t;
    return this;
  }

  paint(c: Color, finish = this.finish): this {
    this.r = c[0]; this.g = c[1]; this.b = c[2]; this.finish = finish;
    return this;
  }

  /** Blend between two colours. */
  mix(a: Color, b: Color, t: number): this {
    this.r = a[0] + (b[0] - a[0]) * t;
    this.g = a[1] + (b[1] - a[1]) * t;
    this.b = a[2] + (b[2] - a[2]) * t;
    return this;
  }

  /** Rotation from Euler angles, applied Z, then X, then Y. */
  turn(x: number, y: number, z: number): this {
    const cx = Math.cos(x / 2), sx = Math.sin(x / 2);
    const cy = Math.cos(y / 2), sy = Math.sin(y / 2);
    const cz = Math.cos(z / 2), sz = Math.sin(z / 2);
    this.qx = cy * sx * cz + sy * cx * sz;
    this.qy = sy * cx * cz - cy * sx * sz;
    this.qz = cy * cx * sz - sy * sx * cz;
    this.qw = cy * cx * cz + sy * sx * sz;
    return this;
  }

  /** Turn the item into a rod of the given thickness running from a to b. */
  rod(ax: number, ay: number, az: number, bx: number, by: number, bz: number, thickness: number): this {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const l = Math.hypot(dx, dy, dz);
    this.at((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    this.size(thickness, l + thickness, thickness, thickness / 2);
    if (l > 1e-5) {
      const w = 1 + dy / l;
      if (w < 1e-5) { this.qx = 1; this.qy = 0; this.qz = 0; this.qw = 0; }
      else {
        const n = Math.hypot(dz / l, dx / l, w);
        this.qx = dz / l / n; this.qy = 0; this.qz = -dx / l / n; this.qw = w / n;
      }
    }
    return this;
  }

  hide(): this {
    this.w = 0;
    return this;
  }
}

export const STRIDE = 16;

/** A list of items drawn with one mesh in one call. */
export class Batch {
  readonly items: Item[] = [];
  data = new Float32Array(64 * STRIDE);
  count = 0;

  add(frame: Frame | null = null): Item {
    const item = new Item(frame);
    this.items.push(item);
    return item;
  }

  /** Write visible items into the instance buffer layout. */
  pack(): void {
    const need = this.items.length * STRIDE;
    if (this.data.length < need) this.data = new Float32Array(need);
    const out = this.data;
    let o = 0;
    for (const it of this.items) {
      if (it.w <= 0.0005 || it.h <= 0.0005 || it.d <= 0.0005) continue;
      const f = it.frame;
      if (f) {
        const k = f.scale;
        if (k <= 0.0005) continue;
        const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
        const x = it.x * k, z = it.z * k;
        out[o] = f.x + x * c + z * s;
        out[o + 1] = f.y + it.y * k;
        out[o + 2] = f.z - x * s + z * c;
        out[o + 3] = it.bevel * k;
        const hy = Math.sin(f.yaw / 2), hw = Math.cos(f.yaw / 2);
        out[o + 4] = hw * it.qx + hy * it.qz;
        out[o + 5] = hw * it.qy + hy * it.qw;
        out[o + 6] = hw * it.qz - hy * it.qx;
        out[o + 7] = hw * it.qw - hy * it.qy;
        out[o + 8] = it.w * k; out[o + 9] = it.h * k; out[o + 10] = it.d * k;
      } else {
        out[o] = it.x; out[o + 1] = it.y; out[o + 2] = it.z; out[o + 3] = it.bevel;
        out[o + 4] = it.qx; out[o + 5] = it.qy; out[o + 6] = it.qz; out[o + 7] = it.qw;
        out[o + 8] = it.w; out[o + 9] = it.h; out[o + 10] = it.d;
      }
      out[o + 11] = it.glow;
      out[o + 12] = it.r; out[o + 13] = it.g; out[o + 14] = it.b; out[o + 15] = it.finish;
      o += STRIDE;
    }
    this.count = o / STRIDE;
  }
}
