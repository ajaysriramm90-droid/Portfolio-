import { LAYOUT, live } from '../core/env';
import { clamp, keys, smooth } from '../core/math';
import { Camera, type Rect } from './engine/camera';
import { Batch, GLOSS, type Item } from './engine/items';
import { normalize, type Vec3 } from './engine/linear';
import { LACQUER, WHITE, type Color } from './engine/palette';
import { Thread, type Drawable } from './engine/renderer';

/** Bounce light for each section ground, so white pieces pick up the colour they sit on. */
const FLOORS: Record<string, Color> = {
  light: [0.92, 0.94, 0.97],
  silver: [0.64, 0.68, 0.75],
  lacquer: [0.86, 0.13, 0.06],
  suit: [0.17, 0.22, 0.36],
  ink: [0.12, 0.155, 0.27],
};

/** Shared input every scene can read. */
export interface Tick {
  /** Seconds of ambient motion. Slows to a stop when the visitor is idle. */
  time: number;
  /** Smoothed pointer position, -1..1. */
  px: number;
  py: number;
}

/**
 * One scroll-driven 3D scene, bound to one section of the page.
 *
 * The section provides `[data-pin]` (the sticky area the scene fills) and one or more
 * `[data-focus]` boxes (where CSS wants the subject to sit).
 */
export abstract class Scene implements Drawable {
  readonly camera = new Camera();
  readonly boxes = new Batch();
  readonly rounds = new Batch();
  readonly cylinders = new Batch();
  readonly threads: Thread[] = [];
  readonly reach = { x: 0, y: 0, z: 0, radius: 4 };
  readonly bead = { x: 0, y: 0, z: 0, power: 0.9, halo: 0, color: LACQUER as Color };
  sun: Vec3 = [0, 1, 0];
  floor: Color;
  portrait: Drawable['portrait'] = null;
  /** True for scenes with something that keeps moving while nobody scrolls. */
  readonly restless: boolean = false;

  /** Section geometry in CSS pixels. */
  top = 0;
  length = 0;
  width = 1;
  height = 1;
  focus: Rect[] = [];
  /** Where the thread crosses the top and bottom edge, as a fraction of the width. */
  inlet = 0.5;
  outlet = 0.5;
  /** Scene above, text below. */
  narrow = false;

  /** Pixels scrolled past the top of the section. */
  scrolled = 0;
  /** 0..1 while the section rises into view, while it is pinned, and while it leaves. */
  enter = 0;
  pinned = 0;
  leave = 0;
  /** Where the pinned area sits on screen right now. */
  offset = 0;

  private readonly pin: HTMLElement;
  protected readonly beadItem: Item;
  protected readonly tone: string;
  /** Strength of the glow around the bead. Only dark grounds have one. */
  protected halo: number;

  constructor(readonly section: HTMLElement) {
    this.pin = section.querySelector<HTMLElement>('[data-pin]') ?? section;
    this.tone = section.dataset.tone ?? 'light';
    this.floor = FLOORS[this.tone];
    this.beadItem = this.rounds.add().paint(this.lineColor, GLOSS);
    this.beadItem.glow = 0.8;
    this.bead.color = this.lineColor;
    this.halo = this.tone === 'ink' || this.tone === 'suit' ? 0.55 : 0;
  }

  /** The thread is lacquer red everywhere except on lacquer red, where it turns white. */
  protected get lineColor(): Color { return this.tone === 'lacquer' ? WHITE : LACQUER; }

  protected addThread(samples: number): Thread {
    const thread = new Thread(this.lineColor, this.tone === 'lacquer' ? LACQUER : WHITE, samples);
    this.threads.push(thread);
    return thread;
  }

  /** Read layout. Called on load and resize only, never while scrolling. */
  measure(scrollY: number): void {
    const box = this.section.getBoundingClientRect();
    const pin = this.pin.getBoundingClientRect();
    this.top = box.top + scrollY;
    this.length = box.height;
    this.width = pin.width;
    this.height = pin.height;
    this.narrow = matchMedia(LAYOUT.stacked).matches;
    this.focus = [...this.section.querySelectorAll<HTMLElement>('[data-focus]')].map((el) => {
      const r = el.getBoundingClientRect();
      const host = el.closest('[data-pin]')!.getBoundingClientRect();
      return { x: r.left - host.left, y: r.top - host.top, w: r.width, h: r.height };
    });
    const style = getComputedStyle(this.section);
    this.inlet = (parseFloat(style.getPropertyValue('--line-in')) || 50) / 100;
    this.outlet = (parseFloat(style.getPropertyValue('--line-out')) || 50) / 100;
  }

  /** Update progress from the scroll position. Returns false when off screen. */
  track(scrollY: number, viewport: number): boolean {
    const y = this.top - scrollY;
    const run = Math.max(this.length - this.height, 1);
    this.scrolled = -y;
    if (live) {
      this.offset = y > 0 ? y : Math.min(0, y + run);
      this.enter = clamp(1 - y / viewport);
      this.pinned = clamp(-y / run);
      this.leave = clamp(-(y + run) / this.height);
    } else {
      // Plain sections show the finished picture and simply scroll by.
      this.offset = y;
      this.enter = this.pinned = this.leave = 1;
    }
    return this.offset < viewport && this.offset > -this.height;
  }

  /** Move every piece to where it belongs at the current progress. */
  abstract update(tick: Tick): void;

  /** Studio light that stays on the camera's shoulder, so faces never fall into shade. */
  protected light(turn = -0.75, lift = 1.15): void {
    const a = this.camera.yaw + turn;
    this.sun = normalize([Math.sin(a), lift, Math.cos(a)]);
  }

  /** World radius of the thread for a constant on-screen thickness. */
  protected get lineRadius(): number {
    return this.camera.unit * clamp(this.width / 330, 2.6, 4.4);
  }

  /** Put the bead at a fraction of the thread and light its surroundings. */
  protected placeBead(thread: Thread, size = 2.5): Vec3 {
    const [x, y, z] = thread.path.at(thread.head * thread.path.length);
    const d = thread.radius * 2 * size;
    this.beadItem.at(x, y, z).size(d, d, d, d / 2);
    this.bead.x = x; this.bead.y = y; this.bead.z = z;
    // The glow fades towards the edges of the scene, because it cannot spill into the next one.
    const row = this.camera.project(x, y, z)[1] / this.height;
    this.bead.halo = this.halo * smooth(clamp(Math.min(row, 1 - row) / 0.2));
    return [x, y, z];
  }

  /** Move the bead along the thread through [progress, arc length] stops. */
  protected drawTo(thread: Thread, at: number, stops: readonly (readonly [number, number])[], size = 2.5): Vec3 {
    thread.radius = this.lineRadius;
    thread.head = clamp(keys(at, stops, (t) => t) / (thread.path.length || 1));
    return this.placeBead(thread, size);
  }

  /** Let go of the start of the line, up to an arc length, so it never runs behind the text. */
  protected release(thread: Thread, length: number, progress: number): void {
    thread.tail = clamp((length * smooth(progress)) / (thread.path.length || 1), 0, thread.head);
  }

  protected lerpFocus(a: Rect, b: Rect, t: number): Rect {
    return {
      x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
      w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t,
    };
  }
}

/**
 * A scene with one subject and one camera move.
 *
 * `shoot(enter, pinned)` must place the camera from its arguments alone. That lets the
 * thread cross the section edges exactly where the neighbouring scene picks it up.
 */
export abstract class Diorama extends Scene {
  protected readonly thread: Thread;

  constructor(section: HTMLElement, samples = 420) {
    super(section);
    this.thread = this.addThread(samples);
  }

  protected abstract shoot(enter: number, pinned: number, tick: Tick): void;

  /** Whole-section progress: 0..1 entering, 1..2 pinned, 2..3 leaving. */
  protected get course(): number { return this.enter + this.pinned + this.leave; }

  /** Thread points across the top and bottom edge, then the camera for this frame. */
  protected frame(tick: Tick, dip = 0.1, rise = 0.1): { top: Vec3[]; bottom: Vec3[] } {
    const { camera, inlet, outlet } = this;
    this.shoot(this.enter, 0, tick);
    const top = [camera.edge(inlet, -0.6), camera.edge(inlet, 0), camera.edge(inlet, dip)];
    this.shoot(1, 1, tick);
    const bottom = [camera.edge(outlet, 1 - rise), camera.edge(outlet, 1), camera.edge(outlet, 1.6)];
    // On phones the text sits below the scene, so the line keeps to the gutter beside it.
    if (this.narrow) bottom.unshift(camera.edge(outlet, 0.56));
    this.shoot(this.enter, this.pinned, tick);
    return { top, bottom };
  }

  protected aim(): void {
    this.camera.aim(this.focus[0], this.width, this.height);
  }
}
