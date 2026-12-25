import { deviceTier, live } from '../core/env';
import { clamp } from '../core/math';
import { Renderer } from './engine/renderer';
import type { Scene, Tick } from './scene';

const IDLE_AFTER = 5; // seconds without input before ambient motion winds down

/** Owns the canvas, picks which scenes are on screen, and stops drawing when nothing changes. */
export class World {
  private width = 1;
  private height = 1;
  private ratio = 1;
  private readonly full: number;
  private readonly tick: Tick = { time: 0, px: 0, py: 0 };
  private pointerX = 0;
  private pointerY = 0;
  private lastInput = 0;
  private lastScroll = -1;
  private lastTime = 0;
  private dirty = true;
  /** Was the last frame drawn, and does anything on screen keep moving on its own? */
  private drew = false;
  private restless = false;
  /** Frame times since the last look, the average before the last change, and whether the ratio is final. */
  private sum = 0;
  private count = -60; // the first second after loading does not count
  private previous = 0;
  private settled = false;
  private readonly listening = new AbortController();

  static async create(
    canvas: HTMLCanvasElement,
    portrait: HTMLImageElement,
    build: () => Scene[],
  ): Promise<World | null> {
    const tier = deviceTier();
    const renderer = Renderer.create(canvas, tier);
    if (!renderer) return null;
    await Promise.all([renderer.compile(), portrait.decode().catch(() => undefined)]);
    renderer.setPortrait(portrait);
    return new World(renderer, build(), tier === 'high' ? 1.75 : 1.5);
  }

  private constructor(readonly renderer: Renderer, readonly scenes: Scene[], maxRatio: number) {
    this.ratio = this.full = Math.min(devicePixelRatio || 1, maxRatio);
    const { signal } = this.listening;
    // Some browsers drop the picture of a tab in the background.
    document.addEventListener('visibilitychange', () => { this.dirty = true; }, { signal });
    if (live) {
      addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse') return;
        this.pointerX = (e.clientX / innerWidth) * 2 - 1;
        this.pointerY = (e.clientY / innerHeight) * 2 - 1;
        this.lastInput = this.lastTime;
      }, { passive: true, signal });
    }
    this.measure();
  }

  stop(): void { this.listening.abort(); }

  measure(): void {
    const { canvas } = this.renderer;
    this.width = canvas.clientWidth;
    this.height = canvas.clientHeight;
    this.renderer.resize(this.width, this.height, this.ratio);
    const y = scrollY;
    for (const scene of this.scenes) scene.measure(y);
    // Every scene takes its place once, because some page links are carried by 3D objects.
    for (const scene of this.scenes) {
      scene.track(y, this.height);
      scene.update(this.tick);
    }
    this.dirty = true;
  }

  /** Called once per animation frame, after smooth scrolling has settled for the frame. */
  frame(now: number, delta: number): void {
    const { tick } = this;
    const y = scrollY;
    const scrolling = Math.abs(y - this.lastScroll) > 0.05;
    this.lastTime = now;
    if (scrolling) this.lastInput = now;

    // Ambient motion slows to a stop when the visitor is idle.
    const energy = live ? 1 - clamp((now - this.lastInput - IDLE_AFTER) / 1.5) : 0;
    tick.time += delta * energy;
    const dx = this.pointerX - tick.px, dy = this.pointerY - tick.py;
    const follow = 1 - Math.exp(-delta * 5);
    tick.px += dx * follow;
    tick.py += dy * follow;

    // Nothing changed, so the last picture stays and the GPU rests.
    const changed = scrolling || this.dirty || Math.abs(dx) + Math.abs(dy) > 0.002 || (energy > 0 && this.restless);
    if (changed) {
      if (this.drew) this.adapt(delta); // may resize, which clears the canvas, so it comes before drawing
      this.draw(y);
    }
    this.drew = changed;
  }

  private draw(y: number): void {
    this.lastScroll = y;
    this.dirty = this.restless = false;
    this.renderer.begin();
    for (const scene of this.scenes) {
      if (!scene.track(y, this.height)) continue;
      scene.update(this.tick);
      this.renderer.draw(scene, scene.offset, scene.width, scene.height, this.flip(scene));
      this.restless ||= scene.restless;
    }
  }

  /** Range of canvas rows (bottom up, device pixels) where the thread swaps colour. */
  private flip(scene: Scene & { flipRange?: readonly [number, number] }): readonly [number, number] {
    const range = scene.flipRange;
    if (!range) return [0, -1];
    const h = this.renderer.canvas.height;
    return [h - range[1] * this.ratio, h - range[0] * this.ratio];
  }

  /**
   * Lowers the pixel ratio while the device cannot keep up. If that does not make frames any
   * faster, the browser is holding the frame rate down (a phone saving power, for example),
   * so full sharpness comes back and stays.
   */
  private adapt(delta: number): void {
    if (this.settled || delta > 0.25) return;
    if (++this.count <= 0) return;
    this.sum += delta;
    if (this.count < 45) return;
    const average = this.sum / this.count;
    this.sum = this.count = 0;
    if (this.previous && average > this.previous * 0.88) {
      this.ratio = this.full;
      this.settled = true;
    } else if (average > 0.024 && this.ratio > 0.8) {
      this.previous = average;
      this.ratio = Math.max(0.75, this.ratio * 0.72);
    } else {
      this.previous = 0;
      return;
    }
    this.renderer.resize(this.width, this.height, this.ratio);
  }
}
