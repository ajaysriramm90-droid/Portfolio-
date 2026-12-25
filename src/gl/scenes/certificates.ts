import { backOut, clamp, easeOut, lerp, seg, smooth, stagger, TAU } from '../../core/math';
import { Frame, GLOSS, type Item } from '../engine/items';
import type { Vec3 } from '../engine/linear';
import { INK, LACQUER, SILVER, STEEL, WHITE } from '../engine/palette';
import { Diorama, type Tick } from '../scene';

const COUNT = 7;
const RADIUS = 1.5;
const RISE = 1.2; // height from one certificate to the next
const STEP = TAU / 4.5; // angle from one certificate to the next
const SHEET = { w: 1.86, h: 1.3, d: 0.09 };

/** Seven certificates on a spiral. It turns one step for each, and the line seals the one in front. */
export class Certificates extends Diorama {
  private readonly column = this.cylinders.add().paint(INK);
  private readonly sheets: {
    frame: Frame; paper: Item; band: Item; lines: Item[]; seal: Item; ribbons: Item[]; arm: Item; row: HTMLElement;
  }[];

  constructor(section: HTMLElement) {
    super(section, 760);
    const rows = [...section.querySelectorAll<HTMLElement>('[data-certificate]')];
    this.sheets = Array.from({ length: COUNT }, (_, i) => {
      const frame = new Frame();
      return {
        frame, row: rows[i],
        paper: this.boxes.add(frame).paint(WHITE),
        band: this.boxes.add(frame).paint(INK),
        lines: [0, 1, 2].map((l) => this.boxes.add(frame).paint(l ? SILVER : STEEL)),
        seal: this.cylinders.add(frame).paint(STEEL, GLOSS),
        ribbons: [0, 1].map(() => this.boxes.add(frame).paint(STEEL)),
        arm: this.boxes.add(frame).paint(STEEL),
      };
    });
  }

  /** Continuous index of the certificate in front, with a rest on each. */
  private indexAt(p: number): number {
    const f = seg(p, 0.03, 0.95) * (COUNT - 0.35);
    const whole = Math.floor(f);
    return Math.min(whole + smooth(seg(f - whole, 0.45, 1)), COUNT - 1);
  }

  protected shoot(enter: number, pinned: number, tick: Tick): void {
    const { camera } = this;
    camera.yaw = 0.16 + (1 - easeOut(enter)) * 0.5 + tick.px * 0.08;
    camera.pitch = 0.16 + tick.py * 0.03;
    camera.ty = -this.indexAt(pinned) * RISE;
    camera.fitW = 4.3;
    camera.fitH = 4.3;
    this.aim();
  }

  update(tick: Tick): void {
    const { enter, pinned: p } = this;
    const { top, bottom } = this.frame(tick);
    this.light(-0.7, 0.9);
    this.reach.y = this.camera.ty; this.reach.radius = 3.6;
    const now = this.indexAt(p);
    const spin = now * STEP - (1 - easeOut(enter)) * 1.6;

    const grow = easeOut(seg(enter, 0.1, 0.7));
    const head = 1.5 * RISE, foot = -(this.narrow ? Math.min(now + 1.1, COUNT - 1) : COUNT - 0.2) * RISE;
    this.column.at(0, (head + foot) / 2, 0).size(0.2 * grow, head - foot, 0.2 * grow, 0.04);

    // The line follows the spiral and passes through every seal.
    const course: Vec3[] = [];
    const detail = 5, lead = 3;
    for (let j = -lead; j <= (COUNT - 1) * detail + (this.narrow ? 0 : 1); j++) {
      const i = j / detail;
      const a = spin - i * STEP;
      const r = RADIUS + 0.26;
      course.push([Math.sin(a) * r + Math.cos(a) * 0.5, -i * RISE - 0.3, Math.cos(a) * r - Math.sin(a) * 0.5]);
    }
    const { path } = this.thread;
    path.reset().curve([...top, ...course, ...bottom], 8);
    const k = path.knots;
    const first = top.length + lead;
    const at = (index: number): number => {
      const f = first + index * detail, whole = Math.floor(f);
      return lerp(k[whole], k[Math.min(whole + 1, k.length - 1)], f - whole);
    };
    this.drawTo(this.thread, this.course, [
      [0, k[1]], [1, k[3]], [1.03, at(0)], ...Array.from({ length: 60 }, (_, s) => {
        const q = 0.03 + (s / 59) * 0.91;
        return [1 + q, at(this.indexAt(q))] as [number, number];
      }), [2, k[k.length - 2]], [3, path.length],
    ]);
    // It lets go of everything more than one certificate back.
    this.release(this.thread, at(Math.max(0, now - 1.1)), seg(p, 0.04, 0.12));

    this.sheets.forEach(({ frame, paper, band, lines, seal, ribbons, arm, row }, i) => {
      const e = backOut(stagger(seg(enter, 0.25, 1), i, COUNT, 0.5), 0.8);
      const a = spin - i * STEP;
      frame.x = Math.sin(a) * RADIUS * e; frame.z = Math.cos(a) * RADIUS * e;
      frame.y = -i * RISE; frame.yaw = a;
      const ahead = this.narrow ? 1 - smooth(seg(i - now, 1.05, 1.6)) : 1; // phones: the text starts there
      const behind = 1 - smooth(seg(now - i, 1.05, 1.6)); // clear of the header
      frame.scale = clamp(e) * lerp(0.92, 1.12, smooth(clamp(1 - Math.abs(now - i)))) * ahead * behind;
      const stamped = smooth(seg(this.stampAt(i), 0, 1));

      paper.at(0, 0, 0).size(SHEET.w, SHEET.h, SHEET.d, 0.04);
      band.at(0, SHEET.h / 2 - 0.15, SHEET.d / 2).size(SHEET.w - 0.2, 0.13, 0.03, 0.012);
      lines.forEach((line, l) => line.at(-0.28 - l * 0.09, 0.16 - l * 0.18, SHEET.d / 2).size(1.04 - l * 0.18, l ? 0.06 : 0.11, 0.025, 0.01));
      const press = 1 + (1 - Math.abs(stamped * 2 - 1)) * 0.35;
      seal.at(0.5, -0.27, SHEET.d / 2 + 0.03).size(0.42 * press, 0.07, 0.42 * press, 0.02).turn(Math.PI / 2, 0, 0).mix(STEEL, LACQUER, stamped);
      ribbons.forEach((ribbon, s) => ribbon.at(0.5 + (s ? 0.07 : -0.07), -0.5, SHEET.d / 2 + 0.012)
        .size(0.1, 0.3, 0.025, 0.008).turn(0, 0, s ? 0.22 : -0.22).mix(STEEL, LACQUER, stamped));
      arm.at(0, 0, -RADIUS / 2).size(0.07, 0.07, RADIUS, 0.02);

      // The list in the page follows the same index.
      if (row) {
        const near = Math.abs(now - i) < 0.5 && this.course > 0.9;
        if (row.classList.contains('is-active') !== near) row.classList.toggle('is-active', near);
        const done = this.stampAt(i) > 0.5;
        if (row.classList.contains('is-done') !== done) row.classList.toggle('is-done', done);
      }
    });
  }

  /** 0..1 as certificate `i` receives its seal. */
  private stampAt(i: number): number {
    return i ? clamp((this.indexAt(this.pinned) - i + 0.16) / 0.14) : seg(this.pinned, 0.022, 0.034);
  }
}
