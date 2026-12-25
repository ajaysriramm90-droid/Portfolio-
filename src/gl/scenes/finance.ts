import { drop, easeInOut, easeOut, hump, lerp, seg, smooth, stagger, TAU } from '../../core/math';
import { GLOSS, type Item } from '../engine/items';
import type { Vec3 } from '../engine/linear';
import { INK, LACQUER, SILVER, STEEL, WHITE, type Color } from '../engine/palette';
import { Diorama, type Tick } from '../scene';

const STACKS = [3, 5, 4, 7, 6, 8, 10];
const COIN = { d: 0.62, h: 0.25, gap: 0.016 };
const FLOOR = 0.1;
const LEVEL = COIN.h + COIN.gap;
const RINGS = [{ n: 18, r: 1.84 }, { n: 25, r: 2.5 }];

/** Share of the ring, colour and height of each category. */
const SLICES: { to: number; color: Color; tall: number }[] = [
  { to: 0.38, color: WHITE, tall: 1.4 },
  { to: 0.6, color: STEEL, tall: 0.9 },
  { to: 0.82, color: SILVER, tall: 2 },
  { to: 1, color: LACQUER, tall: 2.9 },
];

const stackX = (i: number): number => (i - 3) * 0.76;
const stackTop = (i: number): number => FLOOR + STACKS[i] * LEVEL;

/** Finance: coins stack up month by month, then regroup as a spending breakdown. */
export class Finance extends Diorama {
  private readonly base = this.boxes.add().paint(INK);
  private readonly coins: {
    item: Item; at: Vec3; stack: number; last: boolean; ring: Vec3; share: number; slice: number;
  }[] = [];

  constructor(section: HTMLElement) {
    super(section, 640);
    const slots = RINGS.flatMap(({ n, r }) => Array.from({ length: n }, (_, j) => ({ share: (j + 0.5) / n, r })))
      .sort((a, b) => a.share - b.share);
    let n = 0;
    STACKS.forEach((count, stack) => {
      for (let i = 0; i < count; i++, n++) {
        const { share, r } = slots[n];
        const a = share * TAU;
        const slice = SLICES.findIndex((s) => share <= s.to);
        // Slices sit slightly apart, pushed out along their middle.
        const mid = ((slice ? SLICES[slice - 1].to : 0) + SLICES[slice].to) * Math.PI;
        this.coins.push({
          item: this.cylinders.add(), stack, last: i === count - 1, share, slice,
          at: [stackX(stack), FLOOR + (i + 0.5) * LEVEL, 0],
          ring: [-Math.cos(a) * r - Math.cos(mid) * 0.1, 0, Math.sin(a) * -r - Math.sin(mid) * 0.1],
        });
      }
    });
  }

  protected shoot(enter: number, pinned: number, tick: Tick): void {
    const { camera } = this;
    const tilt = easeInOut(seg(pinned, 0.46, 0.8));
    const track = easeInOut(seg(pinned, 0, 0.5));
    camera.yaw = lerp(lerp(0.55, 0.1, track), -0.35, tilt) + (1 - easeOut(enter)) * 0.5 - seg(pinned, 0.78, 1) * 0.25 + tick.px * 0.06;
    camera.pitch = lerp(lerp(0.3, 0.18, track), 1.0, tilt) + tick.py * 0.03;
    camera.ty = lerp(1.5, 0, tilt);
    camera.fitW = lerp(6.1, 6.2, tilt);
    camera.fitH = lerp(4.2, 5.2, tilt);
    this.aim();
  }

  update(tick: Tick): void {
    const { enter, pinned: p, camera } = this;
    const { top, bottom } = this.frame(tick);
    const turn = seg(p, 0.48, 0.8);
    this.light(-0.7, lerp(1.15, 0.62, turn));
    this.reach.y = lerp(1, 0.2, turn); this.reach.radius = 3.9;

    // The trend over the stacks winds into a spiral, then drops through the hole in the middle.
    const bend = easeInOut(seg(turn, 0.1, 0.9));
    const line: Vec3[] = [];
    for (let j = 0; j <= 12; j++) {
      const i = Math.floor(j / 2), mid = j % 2;
      const y = mid ? (stackTop(i) + stackTop(i + 1)) / 2 : stackTop(i);
      const a = (j / 11) * TAU, r = lerp(1.36, 0.62, j / 12);
      line.push([
        lerp(stackX(i) + mid * 0.38, -Math.cos(a) * r, bend),
        lerp(y + 0.13, 0.3, bend),
        lerp(0, -Math.sin(a) * r, bend),
      ]);
    }
    const points: Vec3[] = [
      ...top,
      camera.edge(this.narrow ? 0.12 : 0.455, this.narrow ? 0.14 : 0.2),
      [lerp(stackX(0) - 0.62, -2.6, bend), lerp(stackTop(0) + 0.7, 1.5, bend), 0],
      ...line,
      [lerp(2.9, -0.24, bend), lerp(2.4, 0.16, bend), lerp(0, 0.34, bend)],
      [lerp(3.0, 0.14, bend), lerp(1.4, -0.4, bend), lerp(0, 0.34, bend)],
      [lerp(3.0, 0.7, bend), lerp(0.4, -1.3, bend), lerp(0.2, 0.7, bend)],
      ...bottom,
    ];
    const { path } = this.thread;
    path.reset().curve(points);
    const k = path.knots;
    const first = 5, last = first + 12;
    this.drawTo(this.thread, this.course, [
      [0, k[1]], [1, k[3]], [1.07, k[first]], [1.44, k[last]], [1.8, k[last] + 0.02],
      [1.9, k[last + 2]], [2, k[k.length - 2]], [3, path.length],
    ]);
    this.release(this.thread, k[first], seg(p, 0.42, 0.58));

    const ground = easeOut(seg(enter, 0.2, 0.6)) * (1 - easeInOut(seg(turn, 0, 0.3)));
    this.base.at(0, FLOOR - 0.09, 0).size(5.9 * ground, 0.18, 1.15 * ground, 0.07);

    this.coins.forEach(({ item, at, stack, last: topmost, ring, share, slice }, n) => {
      const fall = stagger(seg(this.course, 0.45, 1.24), n, this.coins.length, 0.72);
      const m = easeInOut(stagger(turn, n, this.coins.length, 0.45));
      const { color, tall } = SLICES[slice];
      const raise = easeOut(seg(p, 0.76 + slice * 0.04, 0.88 + slice * 0.04));
      const h = COIN.h * lerp(1, tall, raise);
      const lit = topmost ? smooth(seg(p, 0.07 + stack * 0.062, 0.1 + stack * 0.062)) : 0;
      item.at(
        lerp(at[0], ring[0], m),
        lerp(at[1] + (1 - drop(fall)) * 3.4, (h - COIN.h) / 2, m) + hump(m) * (1.1 + share * 0.8),
        lerp(at[2], ring[2], m),
      );
      const g = smooth(seg(fall, 0, 0.2));
      item.size(COIN.d * g, h * g, COIN.d * g, 0.035);
      item.turn(m * TAU, 0, hump(m) * 0.8);
      const base = n % 5 === 2 ? STEEL : n % 3 === 0 ? SILVER : WHITE;
      item.mix(base, LACQUER, lit * (1 - m));
      if (m > 0) item.mix([item.r, item.g, item.b], color, smooth(seg(m, 0.3, 0.8)));
      item.finish = GLOSS;
    });
  }
}
