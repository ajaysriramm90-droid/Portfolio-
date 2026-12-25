import { backOut, clamp, drop, easeInOut, easeOut, hump, keys, lerp, random, seg, smooth, stagger } from '../../core/math';
import { Frame, GLOSS, MATTE, RIBBED, type Item } from '../engine/items';
import type { Vec3 } from '../engine/linear';
import { INK, LACQUER, SILVER, STEEL, SUIT, WHITE, type Color } from '../engine/palette';
import { Scene, type Tick } from '../scene';

const PRINT = 9; // shader finish for slabs that carry the portrait
const BLOCK = { w: 3, h: 4.05, d: 1.25 };
const PLATE = { w: 3.5, h: 0.26, d: 3.5, gap: 2.85 };
const N = 5;
const SLAB = BLOCK.h / N;

/** Ground tone behind the block and behind each of the five layers. */
const TONES: Color[] = [
  [0.92, 0.94, 0.97],
  [0.64, 0.68, 0.75],
  [0.86, 0.13, 0.06],
  [0.17, 0.22, 0.36],
  [0.12, 0.155, 0.27],
];
const DARK = [0, 0, 0, 0.5, 0.6];

/** What sits on one plate: `pop` brings it in, `run` is the bead's trip across it. */
interface Layer {
  color: Color;
  route(pop: number): Vec3[];
  animate(pop: number, run: number, tick: Tick): void;
}

/**
 * Hero, about and stack in one continuous shot.
 *
 * A block printed with the portrait is five slabs. The bead lands on it, the slabs shear,
 * the block turns, then opens into the five layers of a full stack application.
 */
export class Tower extends Scene {
  /** Screen rows covered by the lacquer band, where the thread turns white. */
  flipRange: readonly [number, number] = [0, -1];

  private readonly thread = this.addThread(900);
  /** `frame` moves the slab, `deck` is the same place turned round: the stack is seen from behind the portrait. */
  private readonly slabs: { frame: Frame; deck: Frame; item: Item }[] = [];
  private readonly layers: Layer[];

  /** Scroll positions, in pixels from the top of the section. */
  private about = 1;
  private stack = 1;
  private bands: { top: number; height: number; center: number }[] = [];

  constructor(section: HTMLElement) {
    super(section);
    this.portrait = { width: BLOCK.w, height: BLOCK.h };
    for (let i = 0; i < N; i++) {
      const frame = new Frame();
      this.slabs.push({ frame, deck: new Frame(), item: this.boxes.add(frame) });
    }
    this.layers = [this.interface(), this.api(), this.logic(), this.data(), this.delivery()];
  }

  override measure(scrollY: number): void {
    super.measure(scrollY);
    const topOf = (el: Element): number => el.getBoundingClientRect().top + scrollY - this.top;
    this.about = topOf(this.section.querySelector('#about')!);
    this.stack = topOf(this.section.querySelector('#stack')!);
    this.bands = [...this.section.querySelectorAll<HTMLElement>('[data-layer]')].map((el) => {
      const top = topOf(el), height = el.offsetHeight;
      return { top, height, center: top + (height - this.height) / 2 };
    });
  }

  /** Continuous layer index: 0 when the first band is centred, 4 at the last, with a rest at each. */
  private layerAt(s: number): number {
    const { bands } = this;
    if (s <= bands[0].center) return (s - bands[0].center) / this.height;
    for (let i = 1; i < N; i++) {
      if (s <= bands[i].center) {
        return i - 1 + (s - bands[i - 1].center) / (bands[i].center - bands[i - 1].center);
      }
    }
    return N - 1 + (s - bands[N - 1].center) / this.height;
  }

  update(tick: Tick): void {
    const { camera, bands, height: vh } = this;
    const s = this.scrolled;

    const hero = clamp(s / Math.max(this.about - vh * 0.1, 1));
    const about = clamp((s - this.about) / Math.max(this.stack - this.about - vh, 1));
    const open = clamp((s - (this.stack - vh * 1.1)) / (vh * 0.95));
    const l = this.layerAt(s);
    const settled = Math.floor(l) + smooth(seg(l - Math.floor(l), 0.2, 0.8));
    const at = clamp(l < 0 ? 0 : settled, 0, N - 1);

    // ── camera ──────────────────────────────────────────────────────────────
    const toAbout = easeInOut(seg(hero, 0.42, 1));
    const toStack = easeInOut(seg(open, 0, 0.86));
    const across = easeInOut(seg(open, 0.36, 1));
    const front = camera.distance / (camera.distance - BLOCK.d / 2);
    // The portrait turns away before the block opens, so the stack is met from the far side.
    camera.yaw = lerp(lerp(tick.px * 0.12, -0.5 - about * 0.3 + tick.px * 0.06, toAbout), 0.74 - Math.PI + (at - 2) * 0.05, toStack);
    camera.pitch = lerp(lerp(tick.py * 0.05, 0.2, toAbout), 0.54, toStack);
    const [heroBox, aboutBox, stackBox] = this.focus;
    camera.fitW = lerp(lerp(BLOCK.w * front, 4.5, toAbout), 5.1, across);
    camera.fitH = lerp(lerp(BLOCK.h * front, 5.5, toAbout), 4.7, across);
    camera.tx = 0;
    camera.ty = lerp(0, -at * PLATE.gap + 0.42, across);
    camera.aim(this.lerpFocus(this.lerpFocus(heroBox, aboutBox, toAbout), stackBox, across), this.width, vh);
    this.light(lerp(-0.6, -0.95, toStack), lerp(0.72, 0.92, toStack));

    this.reach.y = camera.ty;
    this.reach.radius = lerp(3.3, 4.1, toStack);

    // ── slabs ───────────────────────────────────────────────────────────────
    const shear = smooth(seg(hero, 0.1, 0.42)) * (1 - easeInOut(seg(hero, 0.5, 0.94)));
    const twist = hump(seg(about, 0, 1));
    const morph = easeInOut(seg(open, 0.34, 1));
    for (let i = 0; i < N; i++) {
      const { frame, deck, item } = this.slabs[i];
      const side = i % 2 ? 1 : -1;
      const blockY = BLOCK.h / 2 - (i + 0.5) * SLAB;
      const loose = 1 - morph;
      frame.x = side * [0.95, 0.62, 0.8, 0.55, 0.9][i] * shear * loose;
      frame.y = lerp(blockY - (i - 2) * 0.07 * (shear + twist * 0.6), -i * PLATE.gap, morph);
      frame.yaw = ((i - 2) * 0.2 * twist + side * 0.1 * shear) * loose;
      deck.x = frame.x; deck.y = frame.y; deck.yaw = frame.yaw + Math.PI;
      // On phones the text sits where the next plates would be, so they stay folded until their turn.
      frame.scale = deck.scale = this.narrow ? lerp(1, 1 - smooth(seg(i - at, 0.35, 0.9)), seg(open, 0.45, 0.9)) : 1;
      item.size(lerp(BLOCK.w, PLATE.w, morph), lerp(SLAB, PLATE.h, morph), lerp(BLOCK.d, PLATE.d, morph), lerp(0.028, 0.1, morph));

      if (open < 0.5) item.paint([blockY, 1, 0], PRINT);
      else item.paint(WHITE, MATTE).mix([0.9, 0.915, 0.94], this.layers[i].color, seg(open, 0.5, 0.85));
    }

    // ── what stands on each plate ───────────────────────────────────────────
    const runs: number[] = [];
    for (let i = 0; i < N; i++) {
      const pop = i === 0 ? clamp((l + 0.3) / 0.26) : seg(l - i, -0.86, -0.3);
      runs[i] = seg(l - i, i === 0 ? -0.12 : -0.24, i === N - 1 ? 0.12 : 0.3);
      this.layers[i].animate(pop, runs[i], tick);
    }

    // ── the thread ──────────────────────────────────────────────────────────
    const { path } = this.thread;
    const unit = camera.unit;
    this.thread.radius = this.lineRadius;
    const top = this.slabs[0].frame;
    const blockTop = top.y + this.slabs[0].item.h / 2;
    const points: Vec3[] = [[top.x, blockTop + Math.max(9, 900 * unit), 0]];
    const arrive: number[] = [], depart: number[] = [];
    const landing = blockTop + this.thread.radius * 2.6;
    if (morph < 0.02) {
      points.push([top.x, blockTop - 0.3, 0]);
    } else {
      for (let i = 0; i < N; i++) {
        const { frame } = this.slabs[i];
        const local = this.layers[i].route(easeOut(seg(open, 0.4, 1)));
        for (const [x, y, z] of local) points.push([frame.x - x, frame.y + y, -z]);
      }
      const last = points[points.length - 1];
      const out = camera.edge(this.outlet, 0.84);
      points.push([last[0], last[1] - 0.6, last[2]], ...(this.narrow ? [camera.edge(this.outlet, 0.52)] : []), out, camera.edge(this.outlet, 1.04));
    }
    path.reset().route(points, 0.17);

    const total = path.length;
    let head: number;
    if (morph < 0.02) {
      const hang = landing + 62 * unit;
      const y = lerp(hang, landing, easeInIn(seg(hero, 0, 0.1)));
      head = path.crossing(y);
    } else {
      for (let i = 0; i < N; i++) {
        const { frame } = this.slabs[i];
        arrive[i] = path.crossing(frame.y + PLATE.h / 2 + 0.95);
        depart[i] = path.crossing(frame.y - PLATE.h / 2 - 0.1);
      }
      depart[N - 1] = path.length * 0.5 + arrive[N - 1] * 0.5;
      const stops: [number, number][] = [[-0.5, path.crossing(landing)]];
      for (let i = 0; i < N; i++) {
        stops.push([i + (i === 0 ? -0.14 : -0.26), arrive[i]], [i + (i === N - 1 ? 0.1 : 0.3), depart[i]]);
      }
      const end = this.layerAt(this.length - vh);
      stops[stops.length - 1] = [N - 1 + 0.12, path.crossing(this.slabs[N - 1].frame.y + 1.05)];
      stops.push([Math.max(end, N - 1 + 0.2), total]);
      head = keys(l, stops, linear);
    }
    this.thread.head = clamp(head / total);

    // ── light and line colour follow the bands ──────────────────────────────
    let floor = TONES[0];
    this.halo = 0;
    bands.forEach((band, i) => {
      const t = smooth(seg(s + vh / 2, band.top - vh * 0.12, band.top + vh * 0.12));
      floor = floor.map((c, k) => lerp(c, TONES[i][k], t)) as unknown as Color;
      this.halo = lerp(this.halo, DARK[i], t);
    });
    this.floor = floor;
    this.placeBead(this.thread);

    const lacquer = bands[2];
    this.flipRange = [lacquer.top - s + this.offset, lacquer.top + lacquer.height - s + this.offset];
    const beadRow = camera.project(this.bead.x, this.bead.y, this.bead.z)[1] + this.offset;
    const onRed = beadRow > this.flipRange[0] && beadRow < this.flipRange[1];
    this.beadItem.paint(onRed ? WHITE : LACQUER, GLOSS);
    this.bead.color = onRed ? WHITE : LACQUER;
    this.bead.power = onRed ? 0.35 : 0.9;
  }

  // ── layer 1: a page of an app, and the button that starts it all ──────────
  private interface(): Layer {
    const { deck } = this.slabs[0];
    const y = PLATE.h / 2;
    type Part = { item: Item; at: Vec3; size: Vec3; lift: number };
    const parts: Part[] = [];
    const part = (x: number, z: number, w: number, h: number, d: number, color: Color, lift = 0, finish = MATTE): Part => {
      const p = { item: this.boxes.add(deck).paint(color, finish), at: [x, y + lift + h / 2, z] as Vec3, size: [w, h, d] as Vec3, lift };
      p.item.bevel = Math.min(0.05, h / 2);
      parts.push(p);
      return p;
    };
    part(0, -1.4, 3.1, 0.12, 0.34, INK);
    for (let i = 0; i < 3; i++) part(-1.4 + i * 0.15, -1.4, 0.075, 0.05, 0.075, [WHITE, SILVER, STEEL][i], 0.12);
    part(-1.22, 0.2, 0.66, 0.1, 2.5, SILVER);
    for (let i = 0; i < 4; i++) part(-1.22, -0.78 + i * 0.3, 0.44, 0.05, 0.1, i === 0 ? INK : STEEL, 0.1);
    part(0.42, -0.56, 2.3, 0.14, 1.0, SUIT, 0.06);
    part(0.0, -0.72, 1.1, 0.05, 0.13, WHITE, 0.2);
    part(-0.12, -0.48, 0.86, 0.04, 0.09, STEEL, 0.2);
    for (let i = 0; i < 3; i++) {
      part(-0.4 + i * 0.82, 0.46, 0.7, 0.12, 0.72, SILVER, 0.05);
      part(-0.4 + i * 0.82, 0.34, 0.52, 0.05, 0.3, i === 1 ? INK : STEEL, 0.17);
    }
    part(-0.28, 1.24, 0.94, 0.06, 0.12, STEEL);
    part(-0.42, 1.44, 0.66, 0.05, 0.1, SILVER);
    const button = part(1.1, 1.3, 0.92, 0.22, 0.4, LACQUER, 0, GLOSS);
    button.item.bevel = 0.1;

    return {
      color: WHITE,
      route: (pop) => [[1.1 * pop, y + 1.2, 1.3 * pop], [1.1 * pop, -y - 0.4, 1.3 * pop]],
      animate: (pop, run) => {
        parts.forEach((p, i) => {
          const t = stagger(pop, i, parts.length, 0.55);
          const e = backOut(t, 1.1), grow = smooth(seg(t, 0, 0.5));
          p.item.at(p.at[0], p.at[1] + (1 - e) * (0.9 + p.lift * 3), p.at[2]).grow(...p.size, grow);
        });
        const press = hump(seg(run, 0.12, 0.5));
        const { item, size } = button;
        if (pop > 0.9) item.size(size[0], size[1] * (1 - press * 0.72), size[2]).at(1.1, y + size[1] * (1 - press * 0.72) / 2, 1.3);
      },
    };
  }

  // ── layer 2: a switchboard, where the request finds its route ─────────────
  private api(): Layer {
    const { deck } = this.slabs[1];
    const y = PLATE.h / 2, step = 0.52, half = 2.5;
    const spot = (c: number, r: number): [number, number] => [(c - half) * step, (r - half) * step];
    const course: [number, number][] = [[5, 5], [5, 3], [3, 3], [3, 1], [1, 1], [1, 2], [0, 2]];
    const studs: { item: Item; c: number; r: number; order: number }[] = [];
    for (let c = 0; c < 6; c++) {
      for (let r = 0; r < 6; r++) studs.push({ item: this.cylinders.add(deck).paint(WHITE), c, r, order: orderOn(course, c, r) });
    }
    const lanes = ([[0, 0, 0, 1], [2, 0, 4, 0], [4, 0, 4, 2], [5, 0, 5, 1], [0, 4, 0, 5], [0, 5, 2, 5], [2, 3, 2, 5], [3, 5, 4, 5], [4, 4, 4, 5], [1, 4, 1, 3], [3, 4, 4, 4]] as const)
      .map(([c1, r1, c2, r2]) => ({ item: this.boxes.add(deck).paint(STEEL), a: spot(c1, r1), b: spot(c2, r2) }));
    const lit = [0.12, 0.88] as const;

    return {
      color: SILVER,
      route: (pop) => {
        const line = course.map(([c, r]) => { const [x, z] = spot(c, r); return [x * pop, y + 0.2, z * pop] as Vec3; });
        const [first, last] = [line[0], line[line.length - 1]];
        // Meet the vertical drops of the neighbouring layers.
        return [[1.1 * pop, y + 1.4, 1.3 * pop], [1.1 * pop, y + 0.2, 1.3 * pop], first, ...line.slice(1), last, [last[0], -y - 0.4, last[2]]];
      },
      animate: (pop, run) => {
        const front = seg(run, ...lit) * course.length;
        studs.forEach(({ item, c, r, order }, i) => {
          const e = backOut(stagger(pop, (c + r) / 10, 2, 0.6) * 0.9999 + 0.0001);
          const hit = order >= 0 ? smooth(clamp(front - order + 0.4)) : 0;
          const [x, z] = spot(c, r);
          const h = (0.11 + hit * 0.05) * e;
          item.at(x, y + h / 2, z).size(0.3 * e, h, 0.3 * e, 0.03).mix(i % 7 === 3 ? STEEL : WHITE, LACQUER, hit);
        });
        lanes.forEach(({ item, a, b }, i) => {
          const e = easeOut(stagger(pop, i, lanes.length, 0.5));
          const x2 = lerp(a[0], b[0], e), z2 = lerp(a[1], b[1], e);
          item.at((a[0] + x2) / 2, y + 0.03, (a[1] + z2) / 2)
            .size(Math.abs(x2 - a[0]) + 0.09 * e, 0.06, Math.abs(z2 - a[1]) + 0.09 * e, 0.03);
        });
      },
    };
  }

  // ── layer 3: a cup of Java in the middle of the machine ───────────────────
  private logic(): Layer {
    const { deck } = this.slabs[2];
    const y = PLATE.h / 2;
    const cells: { item: Item; x: number; z: number; d: number }[] = [];
    for (let c = 0; c < 9; c++) {
      for (let r = 0; r < 9; r++) {
        const x = (c - 4) * 0.37, z = (r - 4) * 0.37, d = Math.hypot(x, z);
        if (Math.max(Math.abs(c - 4), Math.abs(r - 4)) <= 2) continue;
        cells.push({ item: this.boxes.add(deck), x, z, d });
      }
    }
    const saucer = this.cylinders.add(deck).paint(WHITE, GLOSS);
    const well = this.cylinders.add(deck).paint(WHITE, GLOSS);
    const cup = this.cylinders.add(deck).paint(WHITE, GLOSS);
    const coffee = this.cylinders.add(deck).paint([0.045, 0.018, 0.01], GLOSS);
    const handle = Array.from({ length: 8 }, () => this.rounds.add(deck).paint(WHITE, GLOSS));
    const exit = [-1.3, -0.26];

    return {
      color: INK,
      route: (pop) => [
        [exit[0] * pop, y + 1.55, exit[1] * pop],
        [0, y + 1.55, 0],
        [0, -y - 0.4, 0],
      ],
      animate: (pop, run, { time }) => {
        const poured = seg(run, 0.42, 1);
        for (const { item, x, z, d } of cells) {
          const e = easeOut(clamp(pop * 2.1 - d * 0.42));
          const ring = Math.exp(-(((d - 0.7 - poured * 2.1) * 2.6) ** 2)) * (1 - poured * 0.5) * (poured > 0 ? 1 : 0);
          const h = (0.16 + 0.1 * Math.sin(d * 4.2 - time * 0.9) + ring * 0.62 + 0.12) * e;
          item.at(x, y + h / 2, z).size(0.3, h, 0.3, 0.035).mix(SUIT, WHITE, clamp(ring * 1.25));
        }
        const e = backOut(seg(pop, 0.2, 0.9), 0.9), g = smooth(seg(pop, 0.15, 0.5));
        const base = y + (1 - e) * 1.1;
        saucer.at(0, base + 0.045, 0).size(1.72 * g, 0.07, 1.72 * g, 0.035);
        well.at(0, base + 0.09, 0).size(1.0 * g, 0.08, 1.0 * g, 0.04);
        cup.at(0, base + 0.49, 0).size(1.04 * g, 0.74 * g, 1.04 * g, 0.07);
        coffee.at(0, base + 0.49 + 0.37 * g + 0.001, 0).size(0.88 * g, 0.012, 0.88 * g, 0.004);
        handle.forEach((item, i) => {
          const a = -1.5 + (i / handle.length) * 3, b = -1.5 + ((i + 1) / handle.length) * 3;
          // Seen in profile: the handle points along the camera's right-hand side.
          const out = (t: number): number => 0.47 + Math.cos(t) * 0.33;
          const up = (t: number): number => base + 0.5 + Math.sin(t) * 0.24;
          item.rod(out(a) * 0.8, up(a), out(a) * -0.6, out(b) * 0.8, up(b), out(b) * -0.6, 0.13 * g);
        });
      },
    };
  }

  // ── layer 4: the thread coils around the database ─────────────────────────
  private data(): Layer {
    const { deck } = this.slabs[3];
    const y = PLATE.h / 2;
    const stacks = [
      { x: 0, z: 0, r: 0.78, discs: 4, h: 0.32 },
      { x: -1.18, z: -1.05, r: 0.38, discs: 3, h: 0.22 },
      { x: 1.22, z: -1.12, r: 0.34, discs: 2, h: 0.22 },
    ].map((s, k) => ({
      ...s,
      items: Array.from({ length: s.discs }, () => this.cylinders.add(deck).paint(k ? STEEL : WHITE)),
      lights: Array.from({ length: s.discs }, () => this.rounds.add(deck).paint(SILVER)),
    }));
    const rows = Array.from({ length: 5 }, (_, i) => ({
      item: this.boxes.add(deck).paint(i ? SUIT : INK),
      cell: this.boxes.add(deck).paint(SILVER),
    }));
    const turns = 2.25, radius = 1.02, rise = 1.62;
    const helix = (t: number): Vec3 => {
      const a = 2.2 - t * turns * Math.PI * 2;
      return [Math.cos(a) * radius, y + 0.16 + rise * (1 - t), Math.sin(a) * radius];
    };

    return {
      color: SILVER,
      route: (pop) => {
        const line: Vec3[] = [[0, y + 2.15, 0]];
        const [sx, , sz] = helix(0);
        line.push([sx * 0.5 * pop, y + 1.98, sz * 0.5 * pop]);
        for (let i = 0; i <= 44; i++) {
          const [x, hy, z] = helix(i / 44);
          line.push([x * pop, hy, z * pop]);
        }
        const [x, , z] = helix(1);
        line.push([x * pop, -y - 0.4, z * pop]);
        return line;
      },
      animate: (pop, run) => {
        stacks.forEach(({ x, z, r, discs, h, items, lights }, k) => {
          for (let i = 0; i < discs; i++) {
            const e = seg(pop, 0.1 + i * 0.13 + k * 0.08, 0.5 + i * 0.13 + k * 0.08);
            const wrap = smooth(clamp(run * (discs + 1.2) - (discs - 1 - i)));
            const gap = 0.05 + (k ? 0 : hump(clamp(run * 1.1)) * 0.06);
            const cy = y + h / 2 + i * (h + gap) + (1 - drop(e)) * 1.6;
            const g = smooth(seg(e, 0, 0.35));
            items[i].at(x, cy, z).size(r * 2 * g, h * g, r * 2 * g, 0.06);
            const lx = 0.62, lz = 0.785;
            lights[i].at(x + lx * r * 0.985, cy, z + lz * r * 0.985).size(0.07 * g, 0.07 * g, 0.07 * g, 0.035);
            lights[i].mix(STEEL, LACQUER, k ? 0 : wrap);
            lights[i].glow = k ? 0 : wrap;
          }
        });
        rows.forEach(({ item, cell }, i) => {
          const e = easeOut(seg(pop, 0.35 + i * 0.07, 0.75 + i * 0.05));
          const z = 1.52 - i * 0.0;
          item.at(-1.3 + i * 0.65, y + 0.04, z).size(0.58 * e, 0.08, 0.16, 0.03);
          cell.hide();
        });
      },
    };
  }

  // ── layer 5: the thread lowers the last container ─────────────────────────
  private delivery(): Layer {
    const { deck } = this.slabs[4];
    const y = PLATE.h / 2, W = 1.42, H = 0.58, D = 0.62;
    const rand = random(7);
    const paints = [SILVER, SUIT, WHITE, STEEL, WHITE, SILVER, STEEL, SUIT, WHITE];
    const yard: { item: Item; at: Vec3; from: number }[] = [];
    const slot = (c: number, r: number, k: number): Vec3 => [(c - 0.5) * (W + 0.09), y + H / 2 + k * (H + 0.015), (r - 1) * (D + 0.12) - 0.1];
    const plan = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 2, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 0, 2]];
    plan.forEach(([c, r, k], i) => {
      yard.push({ item: this.boxes.add(deck).paint(paints[i], RIBBED), at: slot(c, r, k), from: 1.4 + rand() });
    });
    const last = this.boxes.add(deck).paint(LACQUER, RIBBED);
    const lug = this.boxes.add(deck).paint(INK);
    const goal = slot(1, 1, 1);
    const top = goal[1] + H / 2;

    return {
      color: STEEL,
      route: (pop) => [
        [goal[0] * pop, y + 2.6, goal[2] * pop],
        [goal[0] * pop, top + 0.12, goal[2] * pop],
        [goal[0] * pop, top + 0.12, (goal[2] + 1.35) * pop],
        [goal[0] * pop, -0.4, (goal[2] + 1.35) * pop],
      ],
      animate: (pop, run) => {
        yard.forEach(({ item, at, from }, i) => {
          const e = stagger(pop, i, yard.length, 0.62);
          item.at(at[0], at[1] + (1 - drop(e)) * from, at[2]).grow(W, H, D, smooth(seg(e, 0, 0.3)));
          item.bevel = 0.025;
        });
        const g = smooth(seg(pop, 0.55, 0.85));
        const height = Math.max(this.bead.y - deck.y - top - 0.1, 0);
        const hold = run < 1 ? Math.min(height, 1.25) : 0;
        last.at(goal[0], goal[1] + hold, goal[2]).grow(W, H, D, g);
        last.bevel = 0.025;
        lug.at(goal[0], top + hold + 0.03, goal[2]).grow(0.3, 0.07, 0.2, g);
      },
    };
  }
}

const linear = (t: number): number => t;
const easeInIn = (t: number): number => t * t;

/** Position of a grid cell along the request's route, or -1. */
const orderOn = (course: [number, number][], c: number, r: number): number => {
  for (let i = 0; i < course.length - 1; i++) {
    const [c1, r1] = course[i], [c2, r2] = course[i + 1];
    const inC = c >= Math.min(c1, c2) && c <= Math.max(c1, c2), inR = r >= Math.min(r1, r2) && r <= Math.max(r1, r2);
    if (inC && inR) return i + (Math.abs(c - c1) + Math.abs(r - r1)) / (Math.abs(c2 - c1) + Math.abs(r2 - r1));
  }
  return -1;
};
