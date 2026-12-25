import { backOut, clamp, easeInOut, easeOut, hump, lerp, seg, smooth } from '../../core/math';
import { GLOSS, MATTE, type Item } from '../engine/items';
import type { Vec3 } from '../engine/linear';
import { INK, LACQUER, SILVER, STEEL, SUIT, WHITE, type Color } from '../engine/palette';
import { Diorama, type Tick } from '../scene';

const LEVELS = 4, DROP = 1.22, SPREAD = 4.7;
const SWITCHES = [true, false, true, true, false]; // which symptoms are switched on
const SWITCH_Y = 1.5;
const RESULTS = [3.5, 1.9, 1.15];

/** Each tree in the forest: where it stands, its colour, and the way it decides (left 0, right 1). */
const FOREST: { x: number; z: number; paint: Color; twig: Color; way: number[] }[] = [
  { x: 0, z: 0, paint: SUIT, twig: STEEL, way: [1, 0, 1] },
  { x: 0.46, z: -1.5, paint: [0.62, 0.66, 0.73], twig: [0.72, 0.75, 0.8], way: [0, 1, 1] },
  { x: -0.4, z: -2.8, paint: [0.76, 0.79, 0.84], twig: [0.82, 0.84, 0.88], way: [1, 1, 0] },
];

const nodeAt = (level: number, i: number): [number, number] => {
  const n = 2 ** level;
  return [(i - (n - 1) / 2) * (SPREAD / n), -level * DROP];
};

/** Disease prediction: symptoms flip on, and the line decides its way down a small random forest. */
export class Diagnosis extends Diorama {
  private readonly switches = SWITCHES.map((on, i) => ({
    on, x: (i - 2) * 0.92,
    track: this.rounds.add().paint(SILVER),
    knob: this.rounds.add().paint(WHITE, GLOSS),
  }));
  private readonly trees = FOREST.map(({ x, z, paint, twig, way }, t) => {
    const picks = [0];
    way.forEach((w, l) => picks.push(picks[l] * 2 + w));
    const nodes: { item: Item; twig: Item | null; level: number; i: number; chosen: boolean }[] = [];
    for (let level = 0; level < LEVELS; level++) {
      for (let i = 0; i < 2 ** level; i++) {
        nodes.push({
          item: (level === LEVELS - 1 ? this.boxes : this.rounds).add().paint(paint, t ? MATTE : GLOSS),
          twig: level ? this.rounds.add().paint(twig) : null,
          level, i, chosen: picks[level] === i,
        });
      }
    }
    return { x, z, paint, twig, picks, nodes };
  });
  private readonly sheet = this.boxes.add().paint(WHITE);
  private readonly bars = RESULTS.map((_, i) => this.boxes.add().paint(i ? STEEL : LACQUER, i ? MATTE : GLOSS));
  private readonly tags = RESULTS.map(() => this.boxes.add().paint(INK));

  constructor(section: HTMLElement) {
    super(section, 620);
  }

  protected shoot(enter: number, pinned: number, tick: Tick): void {
    const { camera } = this;
    const t = easeInOut(seg(pinned, 0.16, 0.92));
    camera.yaw = lerp(-0.5, 0.36, pinned) - (1 - easeOut(enter)) * 0.4 + tick.px * 0.07;
    camera.pitch = lerp(0.05, 0.2, t) + tick.py * 0.03;
    camera.ty = lerp(0.1, -3.7, t);
    camera.fitW = 5.5;
    camera.fitH = 4.7;
    this.aim();
  }

  update(tick: Tick): void {
    const { enter, pinned: p } = this;
    const { top, bottom } = this.frame(tick);
    this.light(-0.75, 0.8);
    this.reach.y = this.camera.ty; this.reach.z = -0.8; this.reach.radius = 4;

    // Over the switches, back to the root, then down through one decision after another.
    const main = this.trees[0];
    const flick = this.switches.map(({ x, on }) => [x, SWITCH_Y + (on ? 0.2 : 0.46), 0.3] as Vec3);
    const way = main.picks.map((i, level) => { const [x, y] = nodeAt(level, i); return [x, y, 0] as Vec3; });
    const leaf = way[LEVELS - 1];
    const sheetY = -(LEVELS - 1) * DROP - 1.42;
    const { path } = this.thread;
    path.reset().curve([
      ...top, [-2.75, SWITCH_Y + 0.75, 0.3], ...flick,
      [2.55, SWITCH_Y - 0.05, 0.3], [1.7, 0.66, 0.25], [0.35, 0.5, 0.05], way[0],
    ]);
    const root = path.knots.length - 1;
    path.route([...way, [leaf[0], leaf[1] - 0.62, 0], [leaf[0], sheetY + 0.42, 0.24], [leaf[0], sheetY - 0.9, 0.24], ...bottom], 0.12);
    const k = path.knots;
    this.drawTo(this.thread, this.course, [
      [0, k[1]], [1, k[3]], [1.05, k[4]], [1.24, k[8]], [1.36, k[root]],
      [1.46, k[root + 2]], [1.56, k[root + 3]], [1.66, k[root + 4]], [1.76, k[root + 6]],
      [1.88, k[root + 7]], [2, k[k.length - 2]], [3, path.length],
    ]);

    this.switches.forEach(({ on, x, track, knob }, i) => {
      const e = backOut(seg(enter, 0.35 + i * 0.07, 0.7 + i * 0.07), 1.2);
      const g = smooth(seg(e, 0, 0.4));
      const flip = on ? smooth(seg(p, 0.035 + i * 0.048, 0.07 + i * 0.048)) : 0;
      track.at(x, SWITCH_Y + (1 - e) * 1.2, 0).size(0.74 * g, 0.4 * g, 0.3 * g, 0.15 * g).mix(SILVER, LACQUER, flip);
      knob.at(x + lerp(-0.17, 0.17, flip) * g, SWITCH_Y + (1 - e) * 1.2, 0.14).size(0.3 * g, 0.3 * g, 0.3 * g, 0.15 * g);
    });

    this.trees.forEach(({ x: ox, z, paint, twig: bark, nodes }, t) => {
      const grown = this.course - t * 0.06;
      for (const { item, twig, level, i, chosen } of nodes) {
        const [nx, ny] = nodeAt(level, i);
        // Branches grow a little ahead of the decision that will use them.
        const at = 0.55 + level * (t ? 0.2 : 0.26);
        const e = seg(grown, at, at + 0.3);
        const g = clamp(backOut(e, 1.4), 0, 1.3) * smooth(seg(e, 0, 0.2));
        const reached = 0.35 + level * 0.1 + t * 0.045;
        const hit = chosen ? smooth(seg(p, reached, reached + 0.03)) : 0;
        const beat = chosen ? hump(seg(p, reached, reached + 0.08)) : 0;
        const s = (level === 0 ? 0.46 : level === LEVELS - 1 ? 0.34 : 0.38) * g * (1 + beat * 0.45 + hit * 0.16);
        const x = ox + nx, y = ny - t * 0.1;
        item.at(x, y, z).size(s, s, s, level === LEVELS - 1 ? 0.06 : s / 2);
        item.mix(paint, t ? SUIT : LACQUER, hit * (t ? 0.75 : 1));
        if (level === LEVELS - 1) item.turn(0, 0, 0.785 * (1 - hit));
        if (twig) {
          const [px, py] = nodeAt(level - 1, i >> 1);
          const grow = easeOut(seg(e, 0, 0.7));
          if (grow > 0.01) {
            twig.rod(ox + px, py - t * 0.1, z, ox + lerp(px, nx, grow), lerp(py, ny, grow) - t * 0.1, z, 0.07 + (LEVELS - level) * 0.012);
            twig.mix(bark, t ? SUIT : LACQUER, hit * (t ? 0.7 : 1));
          } else twig.hide();
        }
      }
    });

    // The answer: the likeliest result first.
    const show = easeOut(seg(p, 0.6, 0.76));
    this.sheet.at(0, sheetY - 0.34, 0).size(4.5 * show, 1.62 * show, 0.18, 0.08);
    this.bars.forEach((bar, i) => {
      const e = easeOut(seg(p, 0.72 + i * 0.04, 0.88 + i * 0.04));
      const w = Math.max(RESULTS[i] * e, 0.01), y = sheetY + 0.14 - i * 0.44;
      bar.at(-1.72 + w / 2, y, 0.16).size(w * (show > 0.9 ? 1 : 0), i ? 0.2 : 0.28, 0.16, 0.06);
      const tag = 0.14 * backOut(seg(p, 0.72 + i * 0.04, 0.8 + i * 0.04));
      this.tags[i].at(-1.96, y, 0.12).size(tag, tag, 0.08, 0.03);
    });
  }
}
