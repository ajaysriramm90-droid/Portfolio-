import { STOPS } from '../../core/beats';
import { live } from '../../core/env';
import { backOut, clamp, easeOut, lerp, seg, smooth } from '../../core/math';
import { GLOSS, MATTE, type Item } from '../engine/items';
import type { Vec3 } from '../engine/linear';
import { LACQUER, SILVER, STEEL, WHITE, type Color } from '../engine/palette';
import { Diorama, type Tick } from '../scene';

const DATA: Color = [0.075, 0.12, 0.27];
/** Interface, API, logic, data, delivery: the same order as the stack above. */
const COLORS: Color[] = [WHITE, SILVER, LACQUER, DATA, STEEL];

/** Which of the five layers each project uses, oldest project first. */
const PROJECTS: number[][] = [
  [0, 2], // Disease Prediction: HTML and CSS, Python with scikit-learn
  [0, 1, 2, 3, 4], // Finance Tracker: Angular, Express, Node.js, MongoDB, Docker
  [0, 1, 2, 3, 4], // Inventory: Angular, Express, Node.js, MongoDB, Docker
  [0, 1, 2, 3], // Hospital: HTML and CSS, Flask, Python, PostgreSQL
  [2, 4], // IPL tests: Java, Selenium with TestNG
  [0, 1, 2, 3, 4], // AjayShop: React, GraphQL, Node.js, PostgreSQL, Docker
];
const STEP = 3.05;
const SLAB = { w: 1.62, h: 0.4, gap: 0.045 };

/** Six stacks rise along a line, one per project. The camera travels with the bead. */
export class Timeline extends Diorama {
  private readonly stacks: { slabs: Item[]; height: number; x: number }[];
  private readonly labels: HTMLElement[];
  private readonly ticks: Item[] = [];

  constructor(section: HTMLElement) {
    super(section, 800);
    section.classList.add('is-drawn'); // the labels leave the page flow and follow the stacks
    this.labels = [...section.querySelectorAll<HTMLElement>('[data-stop]')];
    this.stacks = PROJECTS.map((layers, k) => ({
      x: k * STEP,
      height: layers.length * (SLAB.h + SLAB.gap),
      slabs: [...layers].reverse().map((layer) => this.boxes.add().paint(COLORS[layer], layer === 2 ? GLOSS : MATTE)),
    }));
    for (let i = 0; i < 46; i++) this.ticks.push(this.boxes.add().paint(DATA));
  }

  protected shoot(enter: number, pinned: number, tick: Tick): void {
    const { camera } = this;
    const last = (PROJECTS.length - 1) * STEP;
    if (!live) {
      // Plain pages see all six at once.
      camera.tx = last / 2; camera.ty = 1; camera.pitch = 0.2; camera.fitW = last + 3.4; camera.fitH = 3;
      return this.aim();
    }
    const span = this.narrow ? 3.7 : 9.4;
    const from = this.narrow ? 0 : span * 0.2;
    camera.tx = lerp(from - (1 - easeOut(enter)) * 2, last - (this.narrow ? 0 : span * 0.17), pinned);
    camera.ty = 0.95;
    camera.yaw = lerp(0.42, -0.3, pinned) + tick.px * 0.04;
    camera.pitch = lerp(0.3, 0.2, pinned) + tick.py * 0.02;
    camera.fitW = span;
    camera.fitH = 3.0;
    this.aim();
  }

  update(tick: Tick): void {
    const { pinned: p } = this;
    const { top, bottom } = this.frame(tick, 0.42, 0.14);
    this.light(-0.7, 1.05);
    this.reach.x = this.camera.tx; this.reach.y = 1;
    this.reach.radius = this.narrow ? 4.2 : 6.6;

    // The line runs along the ground, climbs each stack and steps down again.
    const w = SLAB.w / 2 + 0.2;
    const points: Vec3[] = [...top, [-w - 0.62, 0.02, 0]];
    for (const { x, height } of this.stacks) {
      points.push([x - w, 0.02, 0], [x - w, height + 0.16, 0], [x + w, height + 0.16, 0], [x + w, 0.02, 0]);
    }
    const end = points.pop()!;
    points.push([end[0], 0.5, 0], ...bottom);
    const { path } = this.thread;
    path.reset().route(points, 0.26);
    const { knots } = path;

    const stops: [number, number][] = [[0, knots[1]], [1, knots[3] - 0.3]];
    for (let k = 0; k < STOPS.length; k++) {
      const base = 4 + k * 4;
      const a = STOPS[k];
      stops.push([1 + a, knots[base]], [1 + a + 0.075, knots[base + 1]], [1 + a + 0.105, knots[base + 2]]);
    }
    stops.push([2, knots[knots.length - 2]], [3, path.length]);
    this.drawTo(this.thread, this.course, stops);
    this.release(this.thread, knots[3], this.narrow ? seg(p, 0.01, 0.07) : seg(p, 0.03, 0.13));

    this.stacks.forEach(({ slabs, x }, k) => {
      const a = STOPS[k];
      slabs.forEach((slab, i) => {
        const t = seg(p, a - 0.03 + (i / slabs.length) * 0.075, a + 0.03 + (i / slabs.length) * 0.075);
        const e = backOut(t, 0.7);
        const side = i % 2 ? 1 : -1;
        slab.at(x + side * (1 - e) * 2.4, (i + 0.5) * (SLAB.h + SLAB.gap), side * (1 - e) * 0.8)
          .grow(SLAB.w, SLAB.h, SLAB.w, smooth(seg(t, 0, 0.3)));
        slab.bevel = 0.05;
        slab.turn(0, side * (1 - e) * 0.7, 0);
      });

      // Labels are real links in the page, carried along by the camera.
      const label = this.labels[k];
      const [px, py] = this.camera.project(x - SLAB.w / 2, -0.32, SLAB.w / 2);
      const seen = smooth(seg(p, a - 0.02, a + 0.05)) * (live ? 1 - seg(this.leave, 0.36, 0.56) : 1);
      label.style.transform = `translate(${px.toFixed(1)}px, ${(py + (1 - seen) * 30).toFixed(1)}px)`;
      label.style.opacity = seen.toFixed(3);
      label.style.pointerEvents = seen < 0.5 ? 'none' : '';
    });

    this.ticks.forEach((tickMark, i) => {
      const x = -2.4 + i * (STEP / 6);
      const near = clamp(1 - Math.abs(x - this.bead.x) / 1.1);
      tickMark.at(x, -0.16, 0.0).size(0.05, 0.06, 0.22 + near * 0.3, 0.02).mix(DATA, LACQUER, near);
    });
  }
}
