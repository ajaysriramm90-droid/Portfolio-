import { backOut, clamp, easeInOut, easeOut, hump, lerp, random, seg, smooth, stagger } from '../../core/math';
import { GLOSS, type Item } from '../engine/items';
import type { Vec3 } from '../engine/linear';
import { INK, LACQUER, SILVER, STEEL, SUIT, WHITE, type Color } from '../engine/palette';
import { Diorama, type Tick } from '../scene';

const MID = 2.02;
const CUBE = { size: 0.385, step: 0.41 };
const DAY = { w: 0.46, h: 0.41, stepX: 0.54, stepY: 0.5 };
const FRONT = 0.62;

const col = (c: number): number => (c - 3) * DAY.stepX;
const row = (r: number): number => MID + (2.5 - r) * DAY.stepY;

/** One heartbeat: fraction of a beat across, height above the baseline. */
const BEAT = [
  [0.14, 0], [0.23, 0.17], [0.31, 0], [0.4, 0], [0.45, -0.18], [0.53, 1.2],
  [0.61, -0.52], [0.67, 0], [0.76, 0], [0.87, 0.3], [0.97, 0],
] as const;

/** The same line as a schedule: one point for every point of the two heartbeats. */
const SCHEDULE: [number, number][] = [
  [-2.3, 2], [-2.05, 2], [-1.75, 2], [-1.42, 2], [col(1), 2], [col(1), 1.5], [col(1), 1], [-0.74, 1], [-0.5, 1], [-0.3, 1], [col(3), 1], [col(3), 1.35],
  [col(3), 1.7], [col(3), 2.1], [col(3), 2.5], [col(3), 3], [0.4, 3], [0.72, 3], [col(5), 3], [col(5), 2.5], [col(5), 2], [1.45, 2], [1.8, 2], [2.22, 2],
];

/** Days that end up booked, and when the line reaches them (pinned progress). */
const BOOKED: [c: number, r: number, at: number][] = [
  [1, 1, 0.5], [3, 3, 0.54], [5, 2, 0.58], [4, 4, 0.75], [1, 4, 0.83],
];

/** Hospital: a heartbeat crosses the sign, and the sign opens into an appointment calendar. */
export class Hospital extends Diorama {
  private readonly plinth = this.boxes.add().paint(SILVER);
  private readonly board = this.boxes.add().paint(SUIT);
  private readonly cubes: {
    item: Item; sign: Vec3; day: Vec3; size: Vec3; from: Vec3; color: Color; booked: number;
  }[] = [];

  constructor(section: HTMLElement) {
    super(section, 860);
    const rand = random(5);

    const sign: Vec3[] = [];
    for (const [bx, by] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let i = 0; i < 9; i++) sign.push([(bx * 3 + (i % 3) - 1) * CUBE.step, MID + (by * 3 + Math.floor(i / 3) - 1) * CUBE.step, 0]);
    }
    const days: { at: Vec3; size: Vec3; color: Color; booked: number }[] = [];
    for (let c = 0; c < 7; c++) {
      for (let r = 0; r < 6; r++) {
        days.push({
          at: [col(c), row(r) - (r ? 0 : 0.06), r ? 0.08 : 0.04],
          size: r ? [DAY.w, DAY.h, 0.12] : [DAY.w, 0.2, 0.08],
          color: r ? WHITE : STEEL,
          booked: BOOKED.findIndex(([bc, br]) => bc === c && br === r),
        });
      }
    }
    // Forty-two cubes become days. The last three bind the calendar.
    for (const x of [-1.25, 0, 1.25]) days.push({ at: [x, MID + 1.9, -0.04], size: [0.13, 0.36, 0.26], color: INK, booked: -1 });

    const byColumn = (a: Vec3, b: Vec3): number => a[0] - b[0] || a[1] - b[1];
    sign.sort(byColumn);
    days.sort((a, b) => byColumn(a.at, b.at));
    sign.forEach((at, i) => {
      const { at: day, size, color, booked } = days[i];
      this.cubes.push({
        item: this.boxes.add(), sign: at, day, size, color, booked,
        from: [(rand() - 0.5) * 5, 1 + rand() * 3.4, 1.4 + rand() * 2.4],
      });
    });
  }

  protected shoot(enter: number, pinned: number, tick: Tick): void {
    const { camera } = this;
    const t = easeInOut(pinned);
    camera.yaw = lerp(0.62, -0.4, t) + (1 - easeOut(enter)) * 0.6 + tick.px * 0.06;
    camera.pitch = lerp(0.2, 0.12, t) + tick.py * 0.03;
    camera.ty = MID - 0.1;
    camera.fitW = lerp(5.6, 5.5, t);
    camera.fitH = 4.6;
    this.aim();
  }

  update(tick: Tick): void {
    const { enter, pinned: p } = this;
    const { top, bottom } = this.frame(tick);
    this.light(-0.8, 0.95);
    this.reach.y = MID - 0.2; this.reach.radius = 3.6;
    const open = seg(p, 0.32, 0.62);

    // Two heartbeats, whose points later settle into the steps of a schedule.
    const flat = easeInOut(seg(open, 0.1, 0.9));
    const trace: [number, number][] = [[-2.3, 0], ...[0, 1].flatMap((b) => BEAT.map(([x, y]) => [-2.2 + (b + x) * 2.16, y] as [number, number])), [2.22, 0]];
    const line = trace.map(([x, y], i) => {
      const [sx, sr] = SCHEDULE[i];
      return [lerp(x, sx, flat), lerp(MID + y, row(sr), flat), lerp(FRONT, 0.36, flat)] as Vec3;
    });
    const z = line[0][2];
    const { path } = this.thread;
    path.reset()
      .curve([...top, [0.9, MID + 2.15, -0.9], [-1.5, MID + 1.25, -1.0], [-2.5, line[0][1] + 0.34, -0.45], [-2.56, line[0][1], z * 0.6], line[0]])
      .route([...line, [2.22, row(4), 0.36], [-1.95, row(4), 0.36], [-1.95, row(5) + 0.1, 0.42], [-1.4, row(5) - 0.1, 0.5]], 0.13)
      .curve([[-1.4, row(5) - 0.1, 0.5], [-0.7, 0.42, 1.0], ...bottom]);
    const k = path.knots;
    const start = 7, end = start + line.length; // knots of the trace itself
    this.drawTo(this.thread, this.course, [
      [0, k[1]], [1, k[start]], [1.04, k[start + 1]], [1.17, k[start + 12]], [1.3, k[end - 1]],
      [1.62, k[end - 1] + 0.02], [1.68, k[end]], [1.86, k[end + 1]], [1.92, k[end + 3]],
      [2, k[k.length - 2]], [3, path.length],
    ]);

    const rise = easeOut(seg(enter, 0.15, 0.6));
    this.plinth.at(0, 0, 0).size(4.7 * rise, 0.24, 1.8 * rise, 0.08);
    const spread = easeInOut(seg(open, 0, 0.75));
    this.board.at(0, MID, -0.1).size(4.16 * spread, lerp(1.2, 3.72, spread), 0.16, 0.06);

    const beating = 1 - seg(p, 0.28, 0.34);
    this.cubes.forEach(({ item, sign, day, size, from, color, booked }, i) => {
      const e = easeOut(stagger(seg(enter, 0.3, 1), i, this.cubes.length, 0.55));
      const m = easeInOut(stagger(open, i, this.cubes.length, 0.5));
      const near = Math.exp(-(((sign[0] - this.bead.x) ** 2 + (sign[1] - this.bead.y) ** 2) * 2.6)) * beating * seg(p, 0, 0.03);
      const mark = booked < 0 ? 0 : seg(p, BOOKED[booked][2], BOOKED[booked][2] + 0.05);
      const pop = backOut(mark, 2.2) * mark;
      item.at(
        lerp(sign[0] + from[0] * (1 - e), day[0], m),
        lerp(lerp(from[1], sign[1], e), day[1], m),
        lerp(from[2] * (1 - e) - near * 0.26, day[2], m) + hump(m) * 0.95 + pop * 0.12,
      );
      const s = CUBE.size * smooth(seg(e, 0, 0.35));
      item.size(lerp(s, size[0], m), lerp(s, size[1], m), lerp(s * 1.25, size[2], m), lerp(0.045, 0.04, m));
      item.turn(m * Math.PI, (1 - e) * from[0] * 0.9, (1 - e) * from[2] * 0.5);
      item.mix(SUIT, color, smooth(seg(m, 0.3, 0.7)));
      if (near > 0.01) item.mix(SUIT, LACQUER, clamp(near * 0.9));
      if (mark > 0) item.mix(color, LACQUER, smooth(mark));
      item.finish = mark > 0.5 ? GLOSS : 0;
    });
  }
}
