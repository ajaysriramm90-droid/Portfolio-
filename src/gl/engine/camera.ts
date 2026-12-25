import { cross, frustum, mat4, multiply, view, type Vec3 } from './linear';

/** Pixels, relative to the top left of the scene's pinned area. */
export interface Rect { x: number; y: number; w: number; h: number }

/**
 * A camera that frames its target inside a rectangle laid out by CSS.
 *
 * Every scene fills the whole viewport, but its subject has to sit in the space the text
 * leaves free. The projection is shifted so the target lands on the centre of that
 * rectangle and `fitW` x `fitH` world units fit inside it. Responsive layout stays in CSS.
 */
export class Camera {
  tx = 0; ty = 0; tz = 0;
  yaw = 0; pitch = 0;
  distance = 18;
  fitW = 4; fitH = 4;

  /** World units per CSS pixel on the plane through the target. */
  unit = 0.01;
  eye: Vec3 = [0, 0, 0];
  right: Vec3 = [1, 0, 0];
  up: Vec3 = [0, 1, 0];
  back: Vec3 = [0, 0, 1];
  readonly matrix = mat4();

  private readonly v = mat4();
  private readonly p = mat4();
  private cx = 0; private cy = 0;
  private width = 1; private height = 1;

  aim(rect: Rect, width: number, height: number): void {
    const { yaw, pitch, distance } = this;
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    this.back = [sy * cp, sp, cy * cp];
    this.right = [cy, 0, -sy];
    this.up = cross(this.back, this.right);
    this.eye = [
      this.tx + this.back[0] * distance,
      this.ty + this.back[1] * distance,
      this.tz + this.back[2] * distance,
    ];

    this.width = width; this.height = height;
    this.cx = rect.x + rect.w / 2;
    this.cy = rect.y + rect.h / 2;
    this.unit = Math.max(this.fitW / Math.max(rect.w, 1), this.fitH / Math.max(rect.h, 1));

    const near = Math.max(distance - 14, 1), far = distance + 26;
    const s = (this.unit / distance) * near;
    frustum(this.p, -this.cx * s, (width - this.cx) * s, -(height - this.cy) * s, this.cy * s, near, far);
    multiply(this.matrix, this.p, view(this.v, this.right, this.up, this.back, this.eye));
  }

  /** World position of a point given in fractions of the viewport, on the target plane. */
  edge(fx: number, fy: number): Vec3 {
    const dx = (fx * this.width - this.cx) * this.unit;
    const dy = (this.cy - fy * this.height) * this.unit;
    return [
      this.tx + this.right[0] * dx + this.up[0] * dy,
      this.ty + this.right[1] * dx + this.up[1] * dy,
      this.tz + this.right[2] * dx + this.up[2] * dy,
    ];
  }

  /** Pixel position of a world point inside the pinned area. */
  project(x: number, y: number, z: number): [number, number] {
    const m = this.matrix;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [
      ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * this.width,
      (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * this.height,
    ];
  }
}
