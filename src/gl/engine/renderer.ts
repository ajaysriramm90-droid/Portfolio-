import type { Tier } from '../../core/env';
import type { Camera } from './camera';
import { Batch, STRIDE } from './items';
import { cross, mat4, multiply, normalize, ortho, view, type Mat4, type Vec3 } from './linear';
import { cylinder, roundedBox, type MeshData } from './mesh';
import type { Color } from './palette';
import { Path } from './path';
import * as glsl from './shaders';

const MAX_SAMPLES = 900;
const SIDES = 9;

interface Quality { shadow: number; taps: number; soft: number; box: number; round: number; around: number }
const QUALITY: Record<Tier, Quality> = {
  high: { shadow: 2048, taps: 14, soft: 5.5, box: 3, round: 6, around: 48 },
  low: { shadow: 1024, taps: 8, soft: 2.8, box: 2, round: 4, around: 32 },
};

interface Program { id: WebGLProgram; at: Record<string, WebGLUniformLocation> }
interface Mesh { vao: WebGLVertexArrayObject; instances: WebGLBuffer; count: number }

/** A scroll-drawn line. `head` and `tail` are fractions of its length. */
export class Thread {
  head = 0;
  tail = 0;
  radius = 0.05;
  readonly path: Path;
  texture: WebGLTexture | null = null;
  constructor(readonly color: Color, readonly flip: Color, samples: number) {
    this.path = new Path(Math.min(samples, MAX_SAMPLES));
  }
}

/** Everything the renderer needs to know about one scene for one frame. */
export interface Drawable {
  readonly camera: Camera;
  readonly boxes: Batch;
  readonly rounds: Batch;
  readonly cylinders: Batch;
  readonly threads: readonly Thread[];
  /** Centre and radius of the region that receives shadows. */
  readonly reach: { x: number; y: number; z: number; radius: number };
  readonly sun: Vec3;
  readonly floor: Color;
  readonly bead: { x: number; y: number; z: number; power: number; halo: number; color: Color };
  readonly portrait: { width: number; height: number } | null;
}

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private readonly quality: Quality;
  private readonly programs = {} as Record<'solid' | 'printed' | 'thread' | 'halo' | 'solidShadow' | 'threadShadow', Program>;
  private readonly meshes: Record<'box' | 'round' | 'cylinder', Mesh>;
  private readonly tube: { vao: WebGLVertexArrayObject };
  private readonly shadowMap: { buffer: WebGLFramebuffer; texture: WebGLTexture };
  private readonly sunMatrix: Mat4 = mat4();
  private readonly sunView: Mat4 = mat4();
  private readonly sunBox: Mat4 = mat4();
  private portrait: WebGLTexture | null = null;
  private ratio = 1;

  static create(canvas: HTMLCanvasElement, tier: Tier): Renderer | null {
    const gl = canvas.getContext('webgl2', {
      alpha: true, antialias: true, depth: true, stencil: false,
      premultipliedAlpha: true, powerPreference: 'high-performance',
    });
    return gl ? new Renderer(gl, canvas, tier) : null;
  }

  private constructor(gl: WebGL2RenderingContext, readonly canvas: HTMLCanvasElement, tier: Tier) {
    this.gl = gl;
    this.quality = QUALITY[tier];
    this.meshes = {
      box: this.mesh(roundedBox(this.quality.box)),
      round: this.mesh(roundedBox(this.quality.round)),
      cylinder: this.mesh(cylinder(this.quality.around, 2)),
    };
    this.tube = this.buildTube();
    this.shadowMap = this.buildShadowMap(this.quality.shadow);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0);
  }

  /** Compile everything up front, without blocking the page where the browser allows it. */
  async compile(): Promise<void> {
    const { gl, quality } = this;
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    const defines = `#define TAPS ${quality.taps}\n#define SOFT ${quality.soft.toFixed(2)}\n`;
    const sources = {
      solid: [glsl.solidVertex, glsl.solidFragment, defines],
      printed: [glsl.solidVertex, glsl.solidFragment, `${defines}#define PORTRAIT\n`],
      thread: [glsl.threadVertex, glsl.threadFragment, defines],
      halo: [glsl.haloVertex, glsl.haloFragment, ''],
      solidShadow: [glsl.shadowVertex, glsl.shadowFragment, ''],
      threadShadow: [glsl.threadShadowVertex, glsl.shadowFragment, ''],
    } as const;

    const pending = Object.entries(sources).map(([name, [vertex, fragment, extra]]) => {
      const id = gl.createProgram()!;
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source.replace('#version 300 es\n', `#version 300 es\n${extra}`));
        gl.compileShader(shader);
        gl.attachShader(id, shader);
      }
      gl.linkProgram(id);
      return { name: name as keyof typeof sources, id };
    });

    for (const { name, id } of pending) {
      if (parallel) {
        while (!gl.getProgramParameter(id, parallel.COMPLETION_STATUS_KHR)) {
          await new Promise((next) => setTimeout(next, 8));
        }
      }
      if (!gl.getProgramParameter(id, gl.LINK_STATUS)) {
        const logs = gl.getAttachedShaders(id)?.map((s) => gl.getShaderInfoLog(s)).join('\n');
        throw new Error(`Shader "${name}" failed: ${gl.getProgramInfoLog(id)}\n${logs}`);
      }
      const at: Program['at'] = {};
      const count = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < count; i++) {
        const info = gl.getActiveUniform(id, i)!;
        at[info.name] = gl.getUniformLocation(id, info.name)!;
      }
      this.programs[name] = { id, at };
    }
  }

  setPortrait(image: TexImageSource): void {
    const { gl } = this;
    this.portrait = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.portrait);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }

  resize(width: number, height: number, ratio: number): void {
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    this.ratio = ratio;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  begin(): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  /** Draw a scene into the slice of the canvas that its pinned area covers. */
  draw(scene: Drawable, top: number, width: number, height: number, flip: readonly [number, number]): void {
    const { gl, ratio } = this;
    this.upload(this.meshes.box, scene.boxes);
    this.upload(this.meshes.round, scene.rounds);
    this.upload(this.meshes.cylinder, scene.cylinders);
    for (const thread of scene.threads) this.uploadThread(thread);
    this.aimSun(scene);

    // 1. depth from the key light
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowMap.buffer);
    gl.viewport(0, 0, this.quality.shadow, this.quality.shadow);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 3);
    let program = this.use('solidShadow');
    gl.uniformMatrix4fv(program.at.uCamera, false, this.sunMatrix);
    this.drawSolids(scene);
    program = this.use('threadShadow');
    gl.uniformMatrix4fv(program.at.uCamera, false, this.sunMatrix);
    for (const thread of scene.threads) this.drawThread(program, thread);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // 2. the picture
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const bottom = this.canvas.height - Math.round((top + height) * ratio);
    gl.viewport(0, bottom, Math.round(width * ratio), Math.round(height * ratio));

    program = this.use(scene.portrait && this.portrait ? 'printed' : 'solid');
    this.setLight(program, scene);
    if (scene.portrait && this.portrait) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.portrait);
      gl.uniform1i(program.at.uPortrait, 1);
      gl.uniform2f(program.at.uPrint, scene.portrait.width, scene.portrait.height);
    }
    this.drawSolids(scene);

    if (scene.threads.length) {
      program = this.use('thread');
      this.setLight(program, scene);
      gl.uniform2f(program.at.uFlip, flip[0], flip[1]);
      for (const thread of scene.threads) {
        gl.uniform3fv(program.at.uColor, thread.color as unknown as Float32List);
        gl.uniform3fv(program.at.uFlipColor, thread.flip as unknown as Float32List);
        this.drawThread(program, thread);
      }
    }

    if (scene.bead.halo > 0.01) {
      program = this.use('halo');
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.uniformMatrix4fv(program.at.uCamera, false, scene.camera.matrix);
      gl.uniform3f(program.at.uCenter, scene.bead.x, scene.bead.y, scene.bead.z);
      gl.uniform3fv(program.at.uRight, scene.camera.right);
      gl.uniform3fv(program.at.uUp, scene.camera.up);
      gl.uniform1f(program.at.uSize, scene.camera.unit * 130);
      gl.uniform3fv(program.at.uColor, scene.bead.color as unknown as Float32List);
      gl.uniform1f(program.at.uPower, scene.bead.halo);
      gl.bindVertexArray(this.tube.vao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
  }

  private use(name: keyof Renderer['programs']): Program {
    const program = this.programs[name];
    this.gl.useProgram(program.id);
    return program;
  }

  private setLight(program: Program, scene: Drawable): void {
    const { gl } = this;
    const { at } = program;
    gl.uniformMatrix4fv(at.uCamera, false, scene.camera.matrix);
    gl.uniformMatrix4fv(at.uSunCamera, false, this.sunMatrix);
    gl.uniform3fv(at.uEye, scene.camera.eye);
    gl.uniform3fv(at.uSun, scene.sun);
    gl.uniform3fv(at.uFloor, scene.floor as unknown as Float32List);
    gl.uniform4f(at.uBead, scene.bead.x, scene.bead.y, scene.bead.z, scene.bead.power);
    gl.uniform3fv(at.uBeadColor, scene.bead.color as unknown as Float32List);
    gl.uniform1f(at.uTexel, 1 / this.quality.shadow);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMap.texture);
    gl.uniform1i(at.uShadow, 0);
  }

  private aimSun(scene: Drawable): void {
    const { x, y, z, radius } = scene.reach;
    const back = scene.sun;
    const right = normalize(cross([0, 1, 0.001], back));
    const up = cross(back, right);
    const eye: Vec3 = [x + back[0] * 20, y + back[1] * 20, z + back[2] * 20];
    view(this.sunView, right, up, back, eye);
    ortho(this.sunBox, radius, 20 - radius * 1.8, 20 + radius * 1.8);
    multiply(this.sunMatrix, this.sunBox, this.sunView);
  }

  private drawSolids(scene: Drawable): void {
    this.drawMesh(this.meshes.box, scene.boxes.count);
    this.drawMesh(this.meshes.round, scene.rounds.count);
    this.drawMesh(this.meshes.cylinder, scene.cylinders.count);
  }

  private drawMesh(mesh: Mesh, instances: number): void {
    if (!instances) return;
    this.gl.bindVertexArray(mesh.vao);
    this.gl.drawElementsInstanced(this.gl.TRIANGLES, mesh.count, this.gl.UNSIGNED_SHORT, 0, instances);
  }

  private drawThread(program: Program, thread: Thread): void {
    if (thread.head <= thread.tail) return;
    const { gl } = this;
    const last = thread.path.samples - 1;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, thread.texture);
    gl.uniform1i(program.at.uPath, 2);
    gl.uniform2f(program.at.uSpan, thread.tail * last, thread.head * last);
    gl.uniform1f(program.at.uRadius, thread.radius);
    gl.uniform1f(program.at.uLast, last);
    gl.bindVertexArray(this.tube.vao);
    gl.drawElements(gl.TRIANGLES, last * SIDES * 6, gl.UNSIGNED_SHORT, 0);
  }

  private upload(mesh: Mesh, batch: Batch): void {
    batch.pack();
    if (!batch.count) return;
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.instances);
    gl.bufferData(gl.ARRAY_BUFFER, batch.data, gl.STREAM_DRAW, 0, batch.count * STRIDE);
  }

  private uploadThread(thread: Thread): void {
    const { gl } = this;
    const { samples, texels } = thread.path;
    thread.path.bake();
    gl.activeTexture(gl.TEXTURE2);
    if (!thread.texture) {
      thread.texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, thread.texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, samples, 2);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    } else gl.bindTexture(gl.TEXTURE_2D, thread.texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, samples, 2, gl.RGBA, gl.FLOAT, texels);
  }

  private mesh(data: MeshData): Mesh {
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
    const instances = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(2 + i);
      gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(2 + i, 1);
    }
    gl.bindVertexArray(null);
    return { vao, instances, count: data.indices.length };
  }

  private buildTube(): { vao: WebGLVertexArrayObject } {
    const { gl } = this;
    const rings = new Float32Array(MAX_SAMPLES * SIDES * 2);
    const indices = new Uint16Array((MAX_SAMPLES - 1) * SIDES * 6);
    let o = 0;
    for (let i = 0; i < MAX_SAMPLES; i++) {
      for (let j = 0; j < SIDES; j++) {
        rings[(i * SIDES + j) * 2] = i;
        rings[(i * SIDES + j) * 2 + 1] = (j / SIDES) * Math.PI * 2;
        if (i < MAX_SAMPLES - 1) {
          const a = i * SIDES + j, b = i * SIDES + ((j + 1) % SIDES), c = a + SIDES, d = b + SIDES;
          indices.set([a, b, d, a, d, c], o);
          o += 6;
        }
      }
    }
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, rings, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao };
  }

  private buildShadowMap(size: number): Renderer['shadowMap'] {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    const buffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { buffer, texture };
  }
}
