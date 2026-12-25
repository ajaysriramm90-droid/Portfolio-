/** The few pieces of linear algebra the renderer needs. Matrices are column-major. */
export type Mat4 = Float32Array;
export type Vec3 = [number, number, number];

export const mat4 = (): Mat4 => new Float32Array(16);

export const multiply = (out: Mat4, a: Mat4, b: Mat4): Mat4 => {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b0 + a[r + 4] * b1 + a[r + 8] * b2 + a[r + 12] * b3;
    }
  }
  return out;
};

export const frustum = (
  out: Mat4, l: number, r: number, b: number, t: number, n: number, f: number,
): Mat4 => {
  out.fill(0);
  out[0] = (2 * n) / (r - l);
  out[5] = (2 * n) / (t - b);
  out[8] = (r + l) / (r - l);
  out[9] = (t + b) / (t - b);
  out[10] = -(f + n) / (f - n);
  out[11] = -1;
  out[14] = (-2 * f * n) / (f - n);
  return out;
};

export const ortho = (out: Mat4, size: number, n: number, f: number): Mat4 => {
  out.fill(0);
  out[0] = 1 / size;
  out[5] = 1 / size;
  out[10] = -2 / (f - n);
  out[14] = -(f + n) / (f - n);
  out[15] = 1;
  return out;
};

/** View matrix from an orthonormal camera basis and an eye position. */
export const view = (out: Mat4, right: Vec3, up: Vec3, back: Vec3, eye: Vec3): Mat4 => {
  out[0] = right[0]; out[4] = right[1]; out[8] = right[2];
  out[1] = up[0]; out[5] = up[1]; out[9] = up[2];
  out[2] = back[0]; out[6] = back[1]; out[10] = back[2];
  out[3] = 0; out[7] = 0; out[11] = 0; out[15] = 1;
  out[12] = -(right[0] * eye[0] + right[1] * eye[1] + right[2] * eye[2]);
  out[13] = -(up[0] * eye[0] + up[1] * eye[1] + up[2] * eye[2]);
  out[14] = -(back[0] * eye[0] + back[1] * eye[1] + back[2] * eye[2]);
  return out;
};

export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export const normalize = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
