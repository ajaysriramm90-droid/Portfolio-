import { FLOORS as REACH } from '../../core/beats';
import { backOut, easeInOut, easeOut, hump, lerp, seg, smooth, stagger, TAU } from '../../core/math';
import { GLOSS, MATTE, type Item } from '../engine/items';
import { INK, LACQUER, SILVER, STEEL, SUIT, WHITE, type Color } from '../engine/palette';
import type { Thread } from '../engine/renderer';
import { Diorama, type Tick } from '../scene';

const SIDE = 1.16; // distance of each tower from the middle
const FLOOR_H = 1.86;
const PLATE = { w: 1.84, h: 0.2, d: 1.84 };
const TOP = PLATE.h / 2;
const BELOW = -FLOOR_H * 3.3; // under the edge of the screen

/** Moves the pieces of one model: `pop` builds it, `run` plays it while the line passes. */
type Model = (pop: number, run: number, tick: Tick) => void;

/** Two internships in the same two months: the line splits, both towers grow in step, the line joins again. */
export class Internships extends Diorama {
  private readonly twin: Thread;
  private readonly beads: Item[];
  private readonly plates: { item: Item; side: number; level: number }[] = [];
  private readonly models: Model[][];

  constructor(section: HTMLElement) {
    super(section, 420);
    this.twin = this.addThread(420);
    this.beads = [this.beadItem, this.rounds.add().paint(LACQUER, GLOSS)];
    this.beads[1].glow = 0.8;
    for (const side of [-1, 1]) {
      for (let level = 0; level < 3; level++) {
        this.plates.push({ item: this.boxes.add().paint(level % 2 ? SILVER : SUIT), side, level });
      }
    }
    this.models = [
      [this.browser(-1, 0), this.repair(-1, 1), this.service(-1, 2)],
      [this.devices(1, 0), this.layout(1, 1), this.controls(1, 2)],
    ];
  }

  protected shoot(enter: number, pinned: number, tick: Tick): void {
    const { camera } = this;
    camera.yaw = lerp(0.52, -0.52, pinned) + (1 - easeOut(enter)) * 0.6 + tick.px * 0.07;
    camera.pitch = 0.4 + tick.py * 0.03;
    camera.ty = -FLOOR_H + 0.36;
    camera.fitW = 4.75;
    camera.fitH = 6.1;
    if (this.narrow) {
      // Phones show one floor at a time, close up.
      camera.ty = -this.floorAt(pinned) * FLOOR_H + 0.5;
      camera.fitH = 2.5;
    }
    this.aim();
  }

  /** Continuous index of the floor both lines are on. */
  private floorAt(p: number): number {
    return smooth(seg(p, REACH[1] - 0.2, REACH[1] - 0.04)) + smooth(seg(p, REACH[2] - 0.2, REACH[2] - 0.04));
  }

  /** On phones a floor clears the stage once the lines have left it. */
  private stays(level: number): number {
    return this.narrow ? 1 - smooth(seg(this.floorAt(this.pinned) - level, 0.1, 0.8)) : 1;
  }

  update(tick: Tick): void {
    const { enter, pinned: p } = this;
    const { top, bottom } = this.frame(tick);
    this.light(-0.8, 1.0);
    this.reach.y = this.camera.ty; this.reach.radius = 4;

    // Both lines share their first and last stretch and run side by side in between.
    const z = 0.74, split = 1.66, join = -2 * FLOOR_H - 0.62;
    [this.thread, this.twin].forEach((thread, n) => {
      const x = (n ? 1 : -1) * SIDE;
      const { path } = thread;
      path.reset().route([
        ...top, [0, split + 0.5, z], [0, split, z], [x, split, z], [x, join, z], [0, join, z], [0, join - 0.4, z], ...bottom,
      ], 0.26);
      const k = path.knots;
      const land = (level: number): number => k[5] + split - (TOP - level * FLOOR_H) - 0.1;
      this.drawTo(thread, this.course, [
        [0, k[1]], [1, k[4]], [1 + REACH[0], land(0)],
        [1.27, land(0) + 0.4], [1 + REACH[1], land(1)],
        [1.61, land(1) + 0.4], [1 + REACH[2], land(2)],
        [1.9, land(2) + 0.4], [2, k[k.length - 2]], [3, path.length],
      ]);
      if (this.narrow) {
        // Let go right above the current floor, because the heading sits there.
        const above = land(0) + this.floorAt(p) * FLOOR_H - 1.25;
        this.release(thread, Math.max(k[3], above), seg(p, 0.06, 0.2));
      } else this.release(thread, k[3], seg(p, 0.06, 0.2));
      const [bx, by, bz] = path.at(thread.head * path.length);
      const d = thread.radius * 5;
      this.beads[n].at(bx, by, bz).size(d, d, d, d / 2);
    });
    this.bead.x = 0; this.bead.z = 0.6;

    this.plates.forEach(({ item, side, level }) => {
      const e = this.arrive(level), y = -level * FLOOR_H;
      // Phones have free space at the sides. Elsewhere the text is there, so the plates rise from below,
      // just far enough apart to turn without touching.
      if (this.narrow) item.at(side * (SIDE + (1 - e) * 3), y, 0);
      else item.at(side * (SIDE + (1 - e) * 0.25), lerp(BELOW, y, e), 0);
      item.turn(0, (1 - e) * side * 1.2, 0);
      item.size(PLATE.w, PLATE.h, PLATE.d, 0.08);
      if (e < 0.01) item.hide();
    });
    this.models.forEach((tower) => tower.forEach((model, level) => {
      const pop = level ? seg(p, REACH[level] - (this.narrow ? 0.12 : 0.2), REACH[level] - 0.02) : seg(enter, 0.55, 1);
      model(pop * this.stays(level), seg(p, REACH[level] - 0.02, REACH[level] + 0.2), tick);
    }));
  }

  private arrive(level: number): number {
    const here = level
      ? easeOut(seg(this.pinned, REACH[level] - (this.narrow ? 0.17 : 0.26), REACH[level] - 0.06))
      : easeOut(seg(this.enter, 0.3, 0.8));
    return here * this.stays(level);
  }

  /** A piece that drops onto its plate. */
  private piece(side: number, level: number, color: Color, finish = MATTE, batch = this.boxes) {
    const item = batch.add().paint(color, finish);
    const y0 = -level * FLOOR_H + TOP;
    return {
      item,
      put: (x: number, y: number, z: number, w: number, h: number, d: number, pop: number, bevel = 0.03): void => {
        const e = backOut(pop, 1.1), g = smooth(seg(pop, 0, 0.45));
        item.at(side * SIDE + x, y0 + y + h / 2 + (1 - e) * 0.8, z).size(w * g, h * g, d * g, bevel);
      },
    };
  }

  // ── Data Reef: a web app, a fixed fault, an API in front of a database ────
  private browser(side: number, level: number): Model {
    const frame = this.piece(side, level, WHITE), bar = this.piece(side, level, INK), hero = this.piece(side, level, STEEL);
    const cards = [0, 1, 2].map((i) => this.piece(side, level, i === 1 ? LACQUER : SILVER));
    const lines = [0, 1].map(() => this.piece(side, level, STEEL));
    return (pop, run) => {
      const t = (i: number): number => stagger(pop, i, 7, 0.5);
      frame.put(0, 0.04, -0.3, 1.5, 1.14, 0.12, t(0), 0.05);
      bar.put(0, 1.0, -0.23, 1.5, 0.18, 0.1, t(1), 0.04);
      hero.put(-0.28, 0.56, -0.22, 0.8, 0.34, 0.06, t(2));
      lines.forEach((l, i) => l.put(0.42, 0.74 - i * 0.15, -0.22, 0.4 - i * 0.12, 0.07, 0.05, t(3)));
      cards.forEach((c, i) => {
        const lift = hump(seg(run, 0.1 + i * 0.2, 0.5 + i * 0.2));
        c.put(-0.47 + i * 0.47, 0.13 + lift * 0.08, -0.21 + lift * 0.18, 0.39, 0.32, 0.07, t(4 + i));
      });
    };
  }

  private repair(side: number, level: number): Model {
    const cells = Array.from({ length: 9 }, (_, i) => this.piece(side, level, i === 4 ? LACQUER : i % 2 ? WHITE : STEEL));
    return (pop, run) => {
      cells.forEach((cell, i) => {
        const cx = (i % 3) - 1, cz = Math.floor(i / 3) - 1;
        // The middle block jumps out, turns over and drops back into its place.
        const hop = i === 4 ? hump(seg(run, 0.08, 0.72)) : 0;
        const settle = i === 4 ? 0 : hump(seg(run, 0.66, 0.9)) * 0.06;
        cell.put(cx * 0.44, hop * 0.85 + settle, cz * 0.44 - 0.22, 0.4, 0.4, 0.4, stagger(pop, i, 9, 0.55), 0.05);
        if (i === 4) cell.item.turn(easeInOut(seg(run, 0.08, 0.72)) * Math.PI, 0, 0);
      });
    };
  }

  private service(side: number, level: number): Model {
    const discs = [0, 1, 2].map(() => this.piece(side, level, WHITE, GLOSS, this.cylinders));
    const nodes = [0, 1, 2].map((i) => this.piece(side, level, i === 1 ? LACQUER : INK, GLOSS, this.rounds));
    const wires = [0, 1, 2].map(() => this.boxes.add().paint(STEEL));
    return (pop, run) => {
      const y0 = -level * FLOOR_H + TOP;
      discs.forEach((d, i) => d.put(-0.34, 0.02 + i * 0.28, -0.2, 0.86, 0.24, 0.86, stagger(pop, i, 6, 0.5), 0.05));
      nodes.forEach((n, i) => {
        const t = stagger(pop, 3 + i, 6, 0.5), ping = hump(seg(run, 0.15 + i * 0.18, 0.5 + i * 0.18));
        const s = 0.26 + ping * 0.1;
        n.put(0.6, 0.1 + i * 0.3 - s / 2 + 0.05, -0.2 + (i - 1) * 0.3, s, s, s, t, s / 2);
        const g = easeOut(seg(t, 0.4, 1));
        wires[i].at(side * SIDE + 0.36, y0 + 0.15 + i * 0.3, -0.2 + (i - 1) * 0.15).size(0.44 * g, 0.045, 0.045, 0.02);
        wires[i].turn(0, -(i - 1) * 0.6, 0).mix(STEEL, LACQUER, ping);
      });
    };
  }

  // ── TCS iON: three screen sizes, an aligned layout, a set of controls ─────
  private devices(side: number, level: number): Model {
    const sizes: [number, number, number, number][] = [[-0.2, 1.06, 0.8, -0.44], [0.52, 0.5, 0.72, -0.1], [-0.56, 0.28, 0.52, 0.12]];
    const parts = sizes.map(() => ({
      body: this.piece(side, level, INK), screen: this.piece(side, level, WHITE),
      head: this.piece(side, level, LACQUER), text: this.piece(side, level, SILVER),
    }));
    return (pop, run) => {
      sizes.forEach(([x, w, h, z], i) => {
        const t = stagger(pop, i, 3, 0.5), sweep = easeInOut(seg(run, 0.1 + i * 0.12, 0.6 + i * 0.12));
        const base = i ? 0.02 : 0.2;
        const { body, screen, head, text } = parts[i];
        body.put(x, base, z, w, h, 0.08, t, 0.04);
        screen.put(x, base + 0.05, z + 0.03, w - 0.09, h - 0.1, 0.05, t, 0.02);
        const fill = (w - 0.2) * lerp(0.35, 1, sweep);
        head.put(x - (w - 0.2 - fill) / 2, base + h - 0.27, z + 0.06, fill, 0.11, 0.04, t, 0.015);
        text.put(x, base + 0.13, z + 0.06, w - 0.2, h * 0.36, 0.03, t, 0.015);
      });
    };
  }

  private layout(side: number, level: number): Model {
    // Loose pieces slide onto one grid.
    const goal: [number, number, number, number][] = [[-0.3, 0.42, 1.0, 0.34], [0.56, 0.42, 0.52, 0.34], [-0.56, -0.02, 0.48, 0.4], [0, -0.02, 0.48, 0.4], [0.56, -0.02, 0.52, 0.4], [0, -0.5, 1.6, 0.3]];
    const tiles = goal.map((_, i) => this.piece(side, level, [SUIT, STEEL, WHITE, LACQUER, WHITE, SUIT][i]));
    return (pop, run) => {
      const order = easeInOut(seg(run, 0.05, 0.75));
      goal.forEach(([x, z, w, d], i) => {
        const off = (1 - order) * (i % 2 ? 1 : -1);
        tiles[i].put(x + off * 0.13, 0.02 + (1 - order) * (i % 3) * 0.1, -z - 0.05 + off * 0.1, w, 0.16, d, stagger(pop, i, 6, 0.5), 0.04);
        tiles[i].item.turn(0, off * 0.28, 0);
      });
    };
  }

  private controls(side: number, level: number): Model {
    const tracks = [0, 1, 2].map(() => this.piece(side, level, WHITE, MATTE, this.rounds));
    const fills = [0, 1, 2].map(() => this.piece(side, level, LACQUER, GLOSS, this.rounds));
    const knobs = [0, 1, 2].map(() => this.piece(side, level, INK, GLOSS, this.cylinders));
    const aims = [0.78, 0.45, 0.92];
    return (pop, run, { time }) => {
      aims.forEach((aim, i) => {
        const t = stagger(pop, i, 3, 0.5);
        const v = lerp(0.12, aim, easeInOut(seg(run, 0.05 + i * 0.1, 0.65 + i * 0.1))) + Math.sin(time * 1.1 + i * 2) * 0.008;
        const z = -0.62 + i * 0.42, w = 1.44;
        tracks[i].put(0, 0.03, z, w, 0.14, 0.16, t, 0.07);
        fills[i].put(-w / 2 + (w * v) / 2, 0.05, z, w * v, 0.16, 0.18, t, 0.08);
        knobs[i].put(-w / 2 + w * v, 0.02, z, 0.32, 0.28, 0.32, t, 0.05);
        knobs[i].item.turn(0, v * TAU, 0);
      });
    };
  }
}
