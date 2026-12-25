/**
 * Two parametric meshes cover every solid in the site.
 *
 * Each vertex stores a corner sign and a unit normal instead of a position. The vertex
 * shader builds `corner * (halfSize - bevel) + normal * bevel`, so one mesh gives crisp,
 * undistorted bevels at any size, and a box whose bevel equals its half size is a sphere
 * or a capsule.
 */
export interface MeshData {
  vertices: Float32Array; // corner.xyz, normal.xyz
  indices: Uint16Array;
}

export const roundedBox = (segments: number): MeshData => {
  const samples: [sign: number, tan: number][] = [];
  for (let i = 0; i <= segments; i++) samples.push([-1, -Math.tan((1 - i / segments) * Math.PI / 4)]);
  for (let i = 0; i <= segments; i++) samples.push([1, Math.tan((i / segments) * Math.PI / 4)]);

  const n = samples.length;
  const vertices: number[] = [];
  const indices: number[] = [];

  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const side of [-1, 1]) {
      const base = vertices.length / 6;
      for (const [sv, tv] of samples) {
        for (const [su, tu] of samples) {
          const corner = [0, 0, 0], normal = [0, 0, 0];
          corner[axis] = side; corner[u] = su; corner[v] = sv;
          normal[axis] = side; normal[u] = tu; normal[v] = tv;
          const l = Math.hypot(tu, tv, 1);
          vertices.push(...corner, normal[0] / l, normal[1] / l, normal[2] / l);
        }
      }
      for (let j = 0; j < n - 1; j++) {
        for (let i = 0; i < n - 1; i++) {
          const a = base + j * n + i, b = a + 1, c = a + n, d = c + 1;
          if (side > 0) indices.push(a, b, d, a, d, c);
          else indices.push(a, d, b, a, c, d);
        }
      }
    }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
};

export const cylinder = (around: number, segments: number): MeshData => {
  const vertices: number[] = [];
  const indices: number[] = [];
  const profile: [side: number, angle: number][] = [];
  for (let i = 0; i <= segments; i++) profile.push([-1, (i / segments - 1) * Math.PI / 2]);
  for (let i = 0; i <= segments; i++) profile.push([1, (i / segments) * Math.PI / 2]);

  for (const [side, angle] of profile) {
    const out = Math.cos(angle), y = Math.sin(angle);
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      vertices.push(c, side, s, c * out, y, s * out);
    }
  }
  const row = around + 1;
  for (let j = 0; j < profile.length - 1; j++) {
    for (let i = 0; i < around; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      indices.push(a, d, b, a, c, d);
    }
  }
  for (const side of [-1, 1]) {
    const centre = vertices.length / 6;
    vertices.push(0, side, 0, 0, side, 0);
    const ring = side < 0 ? 0 : (profile.length - 1) * row;
    for (let i = 0; i < around; i++) {
      if (side < 0) indices.push(centre, ring + i, ring + i + 1);
      else indices.push(centre, ring + i + 1, ring + i);
    }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
};
