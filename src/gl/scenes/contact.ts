import { easeInOut, easeOut, hump, lerp, seg, stagger } from '../../core/math';
import { Frame } from '../engine/items';
import type { Vec3 } from '../engine/linear';
import { Diorama, type Tick } from '../scene';

const PRINT = 9; // shader finish for slabs that carry the portrait
const BLOCK = { w: 3, h: 4.05, d: 1.25 };
const N = 5;
const SLAB = BLOCK.h / N;

/** The page ends where it began: the five layers close up, and the portrait looks at you again. */
export class Contact extends Diorama {
  private readonly slabs = Array.from({ length: N }, () => {
    const frame = new Frame();
    return { frame, item: this.boxes.add(frame) };
  });

  constructor(section: HTMLElement) {
    super(section, 620);
    this.portrait = { width: BLOCK.w, height: BLOCK.h };
  }

  /** Where the line comes to rest: right under the email address, in fractions of the pinned area. */
  private rest = { from: 0.4, to: 0.05, y: 0.6 };

  override measure(scrollY: number): void {
    super.measure(scrollY);
    const mail = this.section.querySelector<HTMLElement>('[data-underline]')!;
    // Offsets ignore transforms, so this is right even while the address is still sliding in.
    let left = 0, top = 0;
    for (let el: HTMLElement | null = mail; el && !el.hasAttribute('data-pin'); el = el.offsetParent as HTMLElement | null) {
      left += el.offsetLeft; top += el.offsetTop;
    }
    this.rest = {
      from: (left + mail.offsetWidth) / this.width,
      to: left / this.width,
      y: (top + mail.offsetHeight + 7) / this.height,
    };
  }

  protected shoot(enter: number, pinned: number, tick: Tick): void {
    const { camera } = this;
    const settle = easeInOut(seg(pinned, 0.1, 0.95));
    const front = camera.distance / (camera.distance - BLOCK.d / 2);
    camera.yaw = lerp(1.0, 0, settle) + (1 - easeOut(enter)) * 0.8 + tick.px * 0.14;
    camera.pitch = lerp(0.36, 0.02, settle) + tick.py * 0.06;
    camera.fitW = lerp(5.6, BLOCK.w * front * 1.04, settle);
    camera.fitH = lerp(6.4, BLOCK.h * front * 1.12, settle);
    camera.ty = lerp(-0.2, 0.12, settle);
    this.aim();
  }

  update(tick: Tick): void {
    const { pinned: p } = this;
    const { top } = this.frame(tick);
    this.light(lerp(-0.9, -0.6, p), lerp(0.95, 0.72, p));
    this.reach.radius = 3.6;

    this.slabs.forEach(({ frame, item }, i) => {
      // Bottom slab first, each from its own side.
      const order = N - 1 - i;
      const t = stagger(seg(this.course, 0.35, 1.62), order, N, 0.55);
      const m = easeInOut(t);
      const side = i % 2 ? 1 : -1;
      frame.x = side * (1 - m) * 4.6;
      frame.y = BLOCK.h / 2 - (i + 0.5) * SLAB + (1 - m) * (0.9 + order * 0.25) - hump(m) * 0.1;
      frame.z = (1 - m) * (i - 2) * 0.9;
      frame.yaw = side * (1 - m) * 2.6;
      item.size(BLOCK.w, SLAB, BLOCK.d, 0.028).paint([BLOCK.h / 2 - (i + 0.5) * SLAB, 1, 0], PRINT);
      if (t <= 0) item.hide();
    });

    // Behind the head, round the shoulder, across the last slab, and home to the email address.
    const { camera, rest } = this;
    const on = (fx: number): Vec3 => camera.edge(fx, rest.y);
    const span = rest.from - rest.to;
    const { path } = this.thread;
    const home: Vec3[] = this.narrow
      ? [[2.1, -1.2, 0.2], camera.edge(0.955, 0.5), camera.edge(0.955, rest.y - 0.06)] // down the gutter
      : [[1.5, -1.45, 1.0], [-0.6, -1.72, 1.15], [-2.3, -1.5, 0.5]];
    path.reset().curve([
      ...top, [-2.5, 2.5, 0.2], [-0.6, 1.75, -1.35], [1.5, 0.9, -1.2], [2.25, -0.3, 0], ...home,
      on(rest.from + span * 0.16), on(rest.from), on(rest.from - span * 0.33), on(rest.from - span * 0.66), on(rest.to),
    ]);
    const k = path.knots, n = k.length;
    this.drawTo(this.thread, this.course, [
      [0, k[1]], [1, k[3]], [1.2, k[4]], [1.42, k[6]], [1.66, k[n - 6]], [1.78, k[n - 4]], [1.95, path.length], [3, path.length],
    ]);
    this.release(this.thread, k[n - 4], seg(p, 0.62, 0.92));
  }
}
