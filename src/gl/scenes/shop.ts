import { backOut, clamp, easeInOut, easeOut, hump, lerp, random, seg, smooth, stagger } from '../../core/math';
import { GLOSS, MATTE, type Item } from '../engine/items';
import type { Vec3 } from '../engine/linear';
import { INK, LACQUER, SILVER, STEEL, SUIT, WHITE } from '../engine/palette';
import { Diorama, type Tick } from '../scene';

const FLOOR = 0.12;
const SHELVES = [0.62, 1.42, 2.22];
const PICKS = [2, 8, 12]; // products the line takes off the shelf
const PARCEL: Vec3 = [-1.12, FLOOR, 1.12];
const BOX = { w: 1.0, h: 0.72, d: 0.86, t: 0.05 };
const BARS = [0.5, 0.82, 0.68, 1.12, 1.46];

/** AjayShop: from the shelf, into the parcel, onto the dashboard. */
export class Shop extends Diorama {
  override readonly restless = true; // the awning sways
  private readonly plate = this.boxes.add().paint(WHITE);
  private readonly wall = this.boxes.add().paint(SUIT);
  private readonly shelves = SHELVES.map(() => this.boxes.add().paint(SILVER));
  private readonly posts = [0, 1].map(() => this.boxes.add().paint(INK));
  private readonly awning = Array.from({ length: 9 }, (_, i) => ({
    roof: this.boxes.add().paint(i % 2 ? INK : WHITE),
    lip: this.boxes.add().paint(i % 2 ? INK : WHITE),
  }));
  private readonly products: { item: Item; home: Vec3; size: Vec3; round: boolean }[] = [];
  private readonly walls = Array.from({ length: 5 }, () => this.boxes.add().paint(WHITE));
  private readonly flaps = Array.from({ length: 4 }, () => this.boxes.add().paint(SILVER));
  private readonly bars = BARS.map(() => this.boxes.add().paint(INK));
  private readonly tray = this.boxes.add().paint(SILVER);

  constructor(section: HTMLElement) {
    super(section, 460);
    const rand = random(21);
    const paints = [WHITE, STEEL, LACQUER, SILVER, WHITE, INK];
    SHELVES.forEach((y, row) => {
      for (let c = 0; c < 5; c++) {
        const kind = Math.floor(rand() * 3);
        const h = 0.3 + rand() * 0.2;
        const size: Vec3 = kind === 1 ? [0.26, h + 0.06, 0.26] : [0.36 + rand() * 0.08, h, 0.32];
        const item = (kind === 1 ? this.cylinders : this.boxes).add().paint(paints[(row * 5 + c * 2 + kind) % 6], kind === 1 ? GLOSS : MATTE);
        item.bevel = 0.04;
        this.products.push({ item, size, round: kind === 1, home: [(c - 2) * 0.64, y + 0.04 + size[1] / 2, -1.16] });
      }
    });
  }

  protected shoot(enter: number, pinned: number, tick: Tick): void {
    const { camera } = this;
    const t = easeInOut(pinned);
    camera.yaw = lerp(-0.95, 0.62, t) + (1 - easeOut(enter)) * -0.5 + tick.px * 0.06;
    camera.pitch = lerp(0.4, 0.34, t) + tick.py * 0.03;
    camera.fitW = lerp(5.75, 5.5, hump(pinned));
    camera.fitH = lerp(4.7, 4.4, hump(pinned));
    camera.ty = 1.35;
    this.aim();
  }

  update(tick: Tick): void {
    const { enter, pinned: p } = this;
    const { top, bottom } = this.frame(tick);
    this.light(-0.8, 1.1);
    this.reach.y = 1.2; this.reach.radius = 4;
    const build = seg(enter, 0.25, 1);

    this.plate.at(0, 0, 0).size(4.7, 0.24, 4.0, 0.09);
    const rise = easeOut(seg(build, 0, 0.5));
    this.wall.at(0, FLOOR + 1.42 * rise, -1.52).size(3.5, 2.84 * rise, 0.14, 0.04);
    this.posts.forEach((post, i) => post.at((i ? 1 : -1) * 1.74, FLOOR + 1.42 * rise, -1.18).size(0.1, 2.84 * rise, 0.62, 0.03));
    this.shelves.forEach((shelf, i) => {
      const e = easeOut(stagger(seg(build, 0.2, 0.7), i, 3));
      shelf.at(0, SHELVES[i], -1.16 + (1 - e) * 1.6).grow(3.4, 0.08, 0.6, smooth(seg(e, 0, 0.3)));
      shelf.bevel = 0.02;
    });

    // Striped awning unrolls one strip at a time, then breathes a little.
    this.awning.forEach(({ roof, lip }, i) => {
      const e = backOut(stagger(seg(build, 0.4, 1), i, 9, 0.6), 1.2);
      const tilt = 0.5 * e + Math.sin(tick.time * 1.4 + i * 0.7) * 0.008;
      const x = (i - 4) * 0.405, len = 1.12;
      const cy = Math.cos(tilt), sy = Math.sin(tilt);
      roof.at(x, 3.02 - sy * len / 2, -1.5 + cy * len / 2).size(0.395, 0.07, len * clamp(e, 0, 1), 0.03).turn(tilt, 0, 0);
      lip.at(x, 3.02 - sy * len - 0.12, -1.5 + cy * len + 0.01).size(0.395, 0.28 * clamp(e, 0, 1), 0.06, 0.03);
    });

    // The course of the line: three products, the parcel, the dashboard.
    const picked = PICKS.map((k) => this.products[k].home);
    const [bx, , bz] = PARCEL;
    const seal = FLOOR + BOX.h + 0.09;
    const barX = (i: number): number => 0.42 + i * 0.37;
    const points: Vec3[] = [
      ...top,
      ...picked.map(([x, y, z]) => [x, y + 0.06, z + 0.3] as Vec3),
      [bx - 0.05, 1.75, bz - 0.7],
      [bx, seal + 0.42, bz], [bx, seal, bz], [bx + 0.52, seal, bz],
      [bx + 0.78, FLOOR + 0.32, bz + 0.05],
      ...BARS.map((h, i) => [barX(i), FLOOR + 0.05 + h + 0.12, 1.16] as Vec3),
      [2.62, 1.2, 1.2],
      ...bottom,
    ];
    const { path } = this.thread;
    path.reset().curve(points);
    const k = path.knots;
    this.drawTo(this.thread, this.course, [
      [0, k[1]], [1, k[2]], [1.1, k[3]], [1.2, k[4]], [1.3, k[5]], [1.42, k[7]], [1.52, k[8]], [1.6, k[9]],
      [1.66, k[11]], [1.86, k[15]], [2, k[k.length - 2]], [3, path.length],
    ]);

    this.products.forEach(({ item, home, size, round }, i) => {
      const e = backOut(stagger(seg(build, 0.45, 1), i, 15, 0.7), 1.3);
      const pick = PICKS.indexOf(i);
      const fly = pick < 0 ? 0 : seg(p, 0.12 + pick * 0.1, 0.3 + pick * 0.1);
      const f = easeInOut(fly);
      item.at(
        lerp(home[0], bx + (pick - 1) * 0.26, f),
        lerp(home[1], FLOOR + 0.08 + size[1] / 2, f) + hump(fly) * 0.95 + (1 - e) * 0.4,
        lerp(home[2], bz + (pick === 1 ? -0.12 : 0.1), f) + hump(fly) * 0.35,
      );
      item.grow(...size, clamp(e, 0, 1.2));
      if (!round) item.turn(f * Math.PI * 2, 0, 0);
      if (pick >= 0) item.mix(WHITE, INK, smooth(seg(p, 0.1 + pick * 0.1, 0.14 + pick * 0.1)));
    });

    // Parcel: five walls and four hinged flaps.
    const { w, h, d, t } = BOX;
    const g = easeOut(seg(build, 0.5, 0.9));
    const hop = hump(seg(p, 0.5, 0.58)) * 0.12;
    const y0 = FLOOR + hop;
    this.walls[0].at(bx, y0 + t / 2, bz).size(w * g, t, d * g, 0.015);
    this.walls[1].at(bx - (w - t) / 2 * g, y0 + h / 2 * g, bz).size(t, h * g, d * g, 0.015);
    this.walls[2].at(bx + (w - t) / 2 * g, y0 + h / 2 * g, bz).size(t, h * g, d * g, 0.015);
    this.walls[3].at(bx, y0 + h / 2 * g, bz - (d - t) / 2 * g).size(w * g, h * g, t, 0.015);
    this.walls[4].at(bx, y0 + h / 2 * g, bz + (d - t) / 2 * g).size(w * g, h * g, t, 0.015);
    this.flaps.forEach((flap, i) => {
      const long = i > 1;
      const s = i % 2 ? 1 : -1;
      const close = easeInOut(seg(p, long ? 0.44 : 0.4, long ? 0.52 : 0.47));
      const a = lerp(2.25, 0, close); // hinge angle from closed
      const len = long ? d / 2 : w / 2 - 0.02;
      const lift = Math.sin(a) * len / 2, reach = Math.cos(a) * len / 2;
      const yy = y0 + h * g + (long ? 0.03 : 0.01);
      if (long) flap.at(bx, yy + lift, bz + s * (d / 2 - reach) * g).size(w * g, 0.035, len * g, 0.012).turn(s * a, 0, 0);
      else flap.at(bx + s * (w / 2 - reach) * g, yy + lift, bz).size(len * g, 0.03, d * g, 0.012).turn(0, 0, -s * a);
    });

    const base = easeOut(seg(build, 0.6, 1));
    this.tray.at(1.16, FLOOR + 0.03, 1.16).size(2.1 * base, 0.07, 0.72 * base, 0.03);
    this.bars.forEach((bar, i) => {
      const e = backOut(seg(p, 0.64 + i * 0.045, 0.74 + i * 0.045), 1.4);
      const hh = 0.06 + BARS[i] * e * base;
      bar.at(barX(i), FLOOR + 0.05 + hh / 2, 1.16).size(0.27 * base, hh, 0.4 * base, 0.04);
      bar.mix(SILVER, i === 4 ? LACQUER : INK, clamp(e));
    });
  }
}
