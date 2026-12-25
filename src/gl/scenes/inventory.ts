import { backOut, easeInOut, easeOut, hump, lerp, random, seg, smooth, stagger } from '../../core/math';
import { GLOSS, MATTE, type Item } from '../engine/items';
import type { Vec3 } from '../engine/linear';
import { INK, LACQUER, SILVER, STEEL, SUIT, WHITE, type Color } from '../engine/palette';
import { Diorama, type Tick } from '../scene';

const ROWS = 4, UNITS = 6;
const RACK = { w: 4.3, d: 0.86, first: 0.34, step: 0.86 };
const UNIT = RACK.w / UNITS;
const FACE = 0.86; // where the line runs, in front of the boxes
const TRAY = { y: 0.1, z: 1.92 };

/** [row, unit] of every box the search is looking for. */
const MATCHES = [[3, 4], [3, 1], [2, 3], [1, 5], [1, 0], [0, 2]];

const rowY = (r: number): number => RACK.first + r * RACK.step;

/** Inventory: the line scans every shelf, matches slide out, and the filter lines them up. */
export class Inventory extends Diorama {
  private readonly posts = Array.from({ length: 6 }, () => this.boxes.add().paint(INK));
  private readonly shelves = Array.from({ length: ROWS + 1 }, () => this.boxes.add().paint(STEEL));
  private readonly tray = this.boxes.add().paint(WHITE);
  private readonly stock: {
    item: Item; label: Item; at: Vec3; size: Vec3; color: Color; row: number; match: number; place: number;
  }[] = [];

  constructor(section: HTMLElement) {
    super(section, 760);
    const rand = random(12);
    const paints = [WHITE, SUIT, WHITE, STEEL, INK, WHITE];
    for (let r = 0; r < ROWS; r++) {
      for (let u = 0; u < UNITS; u++) {
        const match = MATCHES.findIndex(([mr, mu]) => mr === r && mu === u);
        if (match < 0 && rand() < 0.12) continue; // a gap: this one is out of stock
        const size: Vec3 = [UNIT - 0.13 - rand() * 0.12, 0.36 + rand() * 0.28, 0.66];
        this.stock.push({
          item: this.boxes.add(), label: this.boxes.add().paint(WHITE), size, row: r, match, place: 0,
          color: paints[Math.floor(rand() * paints.length)],
          at: [(u + 0.5) * UNIT - RACK.w / 2, rowY(r) + 0.04 + size[1] / 2, 0],
        });
      }
    }
    // The filter also sorts: shortest box first.
    this.stock.filter((s) => s.match >= 0).sort((a, b) => a.size[1] - b.size[1]).forEach((s, i) => { s.place = i; });
  }

  protected shoot(enter: number, pinned: number, tick: Tick): void {
    const { camera } = this;
    const t = easeInOut(pinned);
    camera.yaw = lerp(0.68, -0.46, t) + (1 - easeOut(enter)) * 0.5 + tick.px * 0.06;
    camera.pitch = lerp(0.2, 0.36, t) + tick.py * 0.03;
    camera.ty = lerp(1.95, 1.5, t);
    camera.tz = lerp(0, 0.7, t);
    camera.fitW = lerp(5.4, 5.7, t);
    camera.fitH = 4.7;
    this.aim();
  }

  update(tick: Tick): void {
    const { enter, pinned: p } = this;
    const { top, bottom } = this.frame(tick);
    this.light(-0.8, 1.0);
    this.reach.y = 1.6; this.reach.z = 0.5; this.reach.radius = 3.8;

    // Shelf by shelf, top to bottom, then along the tray.
    const edge = RACK.w / 2 + 0.26;
    const lane = (r: number): number => rowY(r) + 0.4;
    const course: Vec3[] = [];
    for (let r = ROWS - 1, right = true; r >= 0; r--, right = !right) {
      course.push([right ? edge : -edge, lane(r), FACE], [right ? -edge : edge, lane(r), FACE]);
    }
    const over = TRAY.y + 0.8;
    course.push([edge, over, TRAY.z], [-edge + 0.3, over, TRAY.z]);
    const { path } = this.thread;
    path.reset().curve([...top, [edge + 0.1, lane(ROWS - 1) + 0.75, 0.4], course[0]]);
    const scan = path.knots.length; // first shelf corner
    path.route([...course, [-edge + 0.3, 0.2, TRAY.z + 0.5], ...bottom], 0.19);
    const k = path.knots;
    const span = 0.52 / ROWS;
    const stops: [number, number][] = [[0, k[1]], [1, k[4]]];
    for (let i = 0; i < ROWS; i++) stops.push([1.03 + i * span, k[scan + i * 2]], [1.03 + (i + 0.86) * span, k[scan + i * 2 + 1]]);
    const after = scan + ROWS * 2;
    stops.push([1.64, k[after]], [1.72, k[after] + 0.05], [1.92, k[after + 1]], [2, k[k.length - 2]], [3, path.length]);
    this.drawTo(this.thread, this.course, stops);
    this.release(this.thread, k[after - 1], seg(p, 0.62, 0.86));

    const up = easeOut(seg(enter, 0.15, 0.62));
    const tall = rowY(ROWS - 1) + RACK.step - 0.06;
    this.posts.forEach((post, i) => {
      const x = ((i % 3) - 1) * (RACK.w / 2 + 0.04), z = (i < 3 ? -1 : 1) * (RACK.d / 2 - 0.05);
      post.at(x, (tall / 2) * up, i % 3 === 1 && i > 2 ? -0.05 : z).size(0.09, tall * up, 0.09, 0.02);
      if (i === 4) post.hide(); // keep the front open
    });
    this.shelves.forEach((shelf, i) => {
      const e = easeOut(stagger(seg(enter, 0.3, 0.8), i, ROWS + 1));
      const y = i < ROWS ? rowY(i) : tall;
      shelf.at((1 - e) * (i % 2 ? 3 : -3), y, 0).size(RACK.w + 0.06, 0.08, RACK.d, 0.025);
      if (e < 0.02) shelf.hide();
    });

    const tray = easeInOut(seg(p, 0.5, 0.64));
    this.tray.at(0, TRAY.y - 0.09 - (1 - tray) * 0.3, TRAY.z).size(4.5 * tray, 0.18, 1.0 * tray, 0.06);

    const filtered = smooth(seg(p, 0.56, 0.7));
    this.stock.forEach(({ item, label, at, size, color, row, match, place }, i) => {
      const e = backOut(stagger(seg(enter, 0.42, 1), i, this.stock.length, 0.66), 1.1);
      const g = smooth(seg(e, 0, 0.4));
      // The scan reaches this box when the bead is level with it.
      const scanned = this.bead.y < lane(row) - 0.3 || p > 0.55 ? 1
        : Math.abs(this.bead.y - lane(row)) < 0.32 && p > 0
          ? seg((row % 2 ? 1 : -1) * (at[0] - this.bead.x), -0.3, 0.1) : 0;
      const near = Math.abs(this.bead.y - lane(row)) < 0.2 ? Math.exp(-((at[0] - this.bead.x) ** 2) * 9) * seg(p, 0, 0.03) : 0;
      if (match >= 0) {
        const m = easeInOut(seg(p, 0.55 + place * 0.02, 0.7 + place * 0.02));
        const out = smooth(scanned);
        item.at(
          lerp(at[0], (place - 2.5) * 0.72, m),
          lerp(at[1], TRAY.y + size[1] / 2, m) + hump(m) * 0.7,
          lerp((1 - e) * 2 + out * 0.3, TRAY.z, m),
        );
        item.grow(...size, g).turn(0, hump(m) * 0.5, 0);
        item.mix(color, LACQUER, out);
        item.finish = out > 0.5 ? GLOSS : MATTE;
      } else {
        item.at(at[0], at[1], (1 - e) * 2 + near * 0.12 - filtered * 0.12).grow(...size, g);
        item.mix(color, SILVER, filtered * 0.8);
      }
      item.bevel = 0.045;
      label.at(item.x, item.y - size[1] * 0.12, item.z + size[2] / 2).size(size[0] * 0.42 * g, 0.09 * g, 0.02, 0.008);
      label.mix(match < 0 && (color === WHITE || color === STEEL) ? SUIT : WHITE, SILVER, match < 0 ? filtered * 0.8 : 0);
      if (match >= 0 && item.qy) label.hide();
    });
  }
}
