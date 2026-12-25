/** GLSL sources. Everything is lit by one soft studio setup, shared through `LIGHT`. */

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/** Key light with soft shadows, sky and floor bounce, a broad reflection and the bead's glow. */
const LIGHT = `
precision highp sampler2DShadow;
uniform sampler2DShadow uShadow;
uniform float uTexel;
uniform vec3 uEye;
uniform vec3 uSun;
uniform vec3 uFloor;
uniform vec4 uBead;
uniform vec3 uBeadColor;
in vec3 vPos;
in vec3 vLight;
out vec4 outColor;

float shadow(float ndl) {
  if (any(greaterThan(abs(vLight - .5), vec3(.5)))) return 1.;
  float z = vLight.z - .0012 - .003 * (1. - ndl);
  float sum = 0.;
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + .5) / float(TAPS)) * SOFT;
    float a = float(i) * 2.39996;
    sum += texture(uShadow, vec3(vLight.xy + vec2(cos(a), sin(a)) * r * uTexel, z));
  }
  return sum / float(TAPS);
}

vec3 light(vec3 base, vec3 n, float gloss, float glow) {
  vec3 v = normalize(uEye - vPos);
  float ndl = dot(n, uSun);
  float lit = max(ndl, 0.) * shadow(max(ndl, 0.));
  vec3 sky = mix(uFloor * .44, vec3(.47, .49, .53), n.y * .5 + .5);
  vec3 col = base * (sky + vec3(.80, .78, .75) * lit);

  vec3 r = reflect(-v, n);
  float fresnel = pow(1. - max(dot(n, v), 0.), 5.);
  float window = smoothstep(.70 + .16 * gloss, .97, dot(r, uSun)) * (.35 + .65 * lit);
  col += (.035 + .05 * gloss + .30 * fresnel) * (window * (1.6 + 3. * gloss) + smoothstep(-.1, .8, r.y) * .55);

  vec3 toBead = uBead.xyz - vPos;
  float near = uBead.w / (1. + dot(toBead, toBead) * 5.);
  col += base * uBeadColor * near * (.35 + .65 * max(dot(n, normalize(toBead)), 0.));

  return mix(col, base * 1.12, glow);
}

vec4 encode(vec3 c) {
  c = clamp(c, 0., 1.);
  return vec4(mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)), 1.);
}
`;

const INSTANCE = `
layout(location = 0) in vec3 aCorner;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 iPlace;   // position, bevel
layout(location = 3) in vec4 iTurn;    // quaternion
layout(location = 4) in vec4 iSize;    // size, glow
layout(location = 5) in vec4 iPaint;   // colour, finish

vec3 turn(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }

vec3 localPosition() {
  vec3 h = iSize.xyz * .5;
  float b = min(iPlace.w, min(h.x, min(h.y, h.z)));
  return aCorner * (h - b) + aNormal * b;
}
`;

export const solidVertex = `${HEAD}${INSTANCE}
uniform mat4 uCamera;
uniform mat4 uSunCamera;
out vec3 vPos;
out vec3 vLight;
out vec3 vNormal;
out vec3 vLocal;
flat out vec4 vPaint;
flat out vec4 vSize;
void main() {
  vec3 l = localPosition();
  vPos = turn(iTurn, l) + iPlace.xyz;
  vNormal = turn(iTurn, aNormal);
  vLocal = l;
  vPaint = iPaint;
  vSize = iSize;
  vec4 s = uSunCamera * vec4(vPos + vNormal * .012, 1.);
  vLight = s.xyz * .5 + .5;
  gl_Position = uCamera * vec4(vPos, 1.);
}`;

export const solidFragment = `${HEAD}${LIGHT}
in vec3 vNormal;
in vec3 vLocal;
flat in vec4 vPaint;
flat in vec4 vSize;
#ifdef PORTRAIT
uniform sampler2D uPortrait;
uniform vec2 uPrint;     // printed width and height in world units
#endif
void main() {
  vec3 n = normalize(vNormal);
  vec3 base = vPaint.rgb;
  float gloss = step(.5, vPaint.a) * step(vPaint.a, 1.5);
  if (vPaint.a > 1.5 && vPaint.a < 2.5) {
    // corrugated steel: pleats run around the long sides
    float wall = 1. - smoothstep(.3, .7, abs(n.y));
    float along = vSize.x > vSize.z ? vLocal.x : vLocal.z;
    float inside = smoothstep(.0, .05, max(vSize.x, vSize.z) * .5 - abs(along) - .02);
    base *= 1. - .30 * wall * inside * smoothstep(.1, .55, abs(fract(along * 11.) - .5));
  }
#ifdef PORTRAIT
  // slabs carry a slice of the portrait on their front face: paint = (slice centre, strength, -)
  if (vPaint.a > 8.5) {
    vec2 uv = vec2(vLocal.x / uPrint.x + .5, .5 - (vPaint.r + vLocal.y) / uPrint.y);
    vec3 photo = texture(uPortrait, uv).rgb;
    float front = (1. - smoothstep(.006, .022, vSize.z * .5 - vLocal.z)) * smoothstep(0., .3, vPaint.g);
    front *= step(-.002, uv.x) * step(uv.x, 1.002);
    base = mix(vec3(.90, .915, .94), photo, front);
  }
#endif
  outColor = encode(light(base, n, gloss, vSize.w));
}`;

export const shadowVertex = `${HEAD}${INSTANCE}
uniform mat4 uCamera;
void main() { gl_Position = uCamera * vec4(turn(iTurn, localPosition()) + iPlace.xyz, 1.); }`;

export const shadowFragment = `${HEAD}void main() {}`;

/** The thread: a tube whose centre line lives in a small float texture. */
const TUBE = `
layout(location = 0) in vec2 aRing;   // sample index, angle
uniform highp sampler2D uPath;
uniform vec2 uSpan;                   // first and last drawn sample
uniform float uRadius;
uniform float uLast;
void tube(out vec3 position, out vec3 normal) {
  float i = clamp(aRing.x, uSpan.x, uSpan.y);
  float a = min(floor(i), uLast - 1.);
  int k = int(a);
  vec3 p = texelFetch(uPath, ivec2(k, 0), 0).xyz;
  vec3 q = texelFetch(uPath, ivec2(k + 1, 0), 0).xyz;
  vec3 before = texelFetch(uPath, ivec2(max(k - 1, 0), 0), 0).xyz;
  vec3 after = texelFetch(uPath, ivec2(min(k + 2, int(uLast)), 0), 0).xyz;
  float f = i - a;
  vec3 tangent = normalize(mix(q - before, after - p, f) + 1e-6);
  vec3 side = normalize(mix(texelFetch(uPath, ivec2(k, 1), 0).xyz, texelFetch(uPath, ivec2(k + 1, 1), 0).xyz, f));
  vec3 other = cross(tangent, side);
  normal = side * cos(aRing.y) + other * sin(aRing.y);
  position = mix(p, q, f) + normal * uRadius;
}
`;

export const threadVertex = `${HEAD}${TUBE}
uniform mat4 uCamera;
uniform mat4 uSunCamera;
out vec3 vPos;
out vec3 vLight;
out vec3 vNormal;
void main() {
  tube(vPos, vNormal);
  vLight = (uSunCamera * vec4(vPos + vNormal * .02, 1.)).xyz * .5 + .5;
  gl_Position = uCamera * vec4(vPos, 1.);
}`;

export const threadFragment = `${HEAD}${LIGHT}
in vec3 vNormal;
uniform vec3 uColor;
uniform vec3 uFlipColor;
uniform vec2 uFlip;     // window-space y range where the thread takes the other colour
void main() {
  vec3 base = gl_FragCoord.y > uFlip.x && gl_FragCoord.y < uFlip.y ? uFlipColor : uColor;
  outColor = encode(light(base, normalize(vNormal), 1., .45));
}`;

export const threadShadowVertex = `${HEAD}${TUBE}
uniform mat4 uCamera;
void main() { vec3 p, n; tube(p, n); gl_Position = uCamera * vec4(p, 1.); }`;

/** Additive halo around the bead, only used on dark grounds. */
export const haloVertex = `${HEAD}
layout(location = 0) in vec2 aRing;
uniform mat4 uCamera;
uniform vec3 uCenter, uRight, uUp;
uniform float uSize;
out vec2 vAt;
void main() {
  int i = gl_VertexID;
  vAt = vec2(float(i & 1), float(i >> 1)) * 2. - 1.;
  gl_Position = uCamera * vec4(uCenter + (uRight * vAt.x + uUp * vAt.y) * uSize, 1.);
}`;

export const haloFragment = `${HEAD}
in vec2 vAt;
uniform vec3 uColor;
uniform float uPower;
out vec4 outColor;
void main() {
  float d = max(1. - length(vAt), 0.);
  float noise = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) - .5; // hides banding on dark grounds
  outColor = vec4(uColor * d * d * d * uPower + noise / 255. * step(.02, d), 0.);
}`;
