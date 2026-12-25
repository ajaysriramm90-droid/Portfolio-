import { backOut, clamp, easeInOut, easeOut, hump, lerp, seg, smooth, stagger, TAU } from '../../core/math';
import { GLOSS, MATTE, type Item } from '../engine/items';
import { INK, LACQUER, SILVER, STEEL, SUIT, WHITE, type Color } from '../engine/palette';
import { Diorama, type Tick } from '../scene';

const FIELD = 4.7;
const TIERS = 4, SEATS = 38;
const ARC = { from: 0.62, sweep: TAU - 1.24 }; // the stands stay open towards the camera
const TURF: Color = [0.03, 0.072, 0.142];
const MOWN: Color = [0.04, 0.092, 0.176];
const BAT = 1.12; // distance of each wicket from the middle of the pitch
const HIT = 0.42;

/** IPL tests: a rig bowls, a rig bats, and three checks light up on the scoreboard. */
export class Cricket extends Diorama {
  override readonly restless = true; // the crowd cheers
  private readonly rope = this.cylinders.add().paint(SILVER);
  private readonly field = this.cylinders.add().paint(TURF);
  private readonly rings = [0, 1].map((i) => this.cylinders.add().paint(i ? TURF : MOWN));
  private readonly pitch = this.boxes.add().paint([0.52, 0.55, 0.6]);
  private readonly creases = [0, 1].map(() => this.boxes.add().paint(WHITE));
  private readonly stumps = Array.from({ length: 6 }, () => this.cylinders.add().paint(WHITE, GLOSS));
  private readonly bails = Array.from({ length: 2 }, () => this.boxes.add().paint(LACQUER));
  private readonly seats: { item: Item; tier: number; at: number; tint: number }[] = [];
  private readonly lamps = Array.from({ length: 4 }, () => ({
    post: this.cylinders.add().paint(STEEL),
    panel: this.boxes.add().paint(WHITE),
  }));
  private readonly bowler = { box: this.boxes.add().paint(WHITE), wheels: [0, 1].map(() => this.cylinders.add().paint(LACQUER, GLOSS)) };
  private readonly rig = { foot: this.boxes.add().paint(WHITE), bat: this.boxes.add().paint(WHITE), grip: this.rounds.add().paint(LACQUER, GLOSS) };
  private readonly board = this.boxes.add().paint(INK);
  private readonly legs = [0, 1].map(() => this.boxes.add().paint(STEEL));
  private readonly checks = Array.from({ length: 3 }, () => ({
    lamp: this.boxes.add().paint(SUIT),
    text: this.boxes.add().paint(STEEL),
    score: this.boxes.add().paint(SUIT),
  }));

  constructor(section: HTMLElement) {
    super(section, 640);
    for (let tier = 0; tier < TIERS; tier++) {
      for (let i = 0; i < SEATS; i++) {
        this.seats.push({ item: this.boxes.add(), tier, at: i / (SEATS - 1), tint: (i * 7 + tier * 5) % 11 });
      }
    }
  }

  protected shoot(enter: number, pinned: number, tick: Tick): void {
    const { camera } = this;
    const low = easeInOut(seg(pinned, 0, 0.34)), high = easeInOut(seg(pinned, 0.46, 0.9));
    camera.yaw = lerp(lerp(0.75, 0.2, low), -0.36, high) + (1 - easeOut(enter)) * 0.7 + tick.px * 0.06;
    camera.pitch = lerp(lerp(0.98, 0.36, low), 0.56, high) + tick.py * 0.03;
    camera.ty = lerp(lerp(0, 0.85, low), 0.6, high);
    camera.fitW = lerp(lerp(8.9, 8.2, low), 8.6, high);
    camera.fitH = lerp(lerp(6.4, 5.2, low), 5.6, high);
    this.aim();
  }

  update(tick: Tick): void {
    const { enter, pinned: p } = this;
    const { top, bottom } = this.frame(tick);
    this.light(-0.5, 1.0);
    this.reach.y = 0.6; this.reach.radius = 5.6;
    const build = seg(enter, 0.2, 1);

    // One ball: released, bounced, hit for six over the open end.
    const { path } = this.thread;
    path.reset().curve([
      ...top, [1.9, 3.1, -2.2], [0.4, 1.7, -2.3], [0, 1.02, -BAT - 0.36],
      [0, 0.22, 0.3], [0.1, 0.52, BAT - 0.3],
      [-0.6, 1.9, -0.6], [-1.3, 2.7, -1.6], [-2.0, 2.6, 0.2], [-1.5, 2.0, 2.6],
      ...bottom,
    ]);
    const k = path.knots;
    this.drawTo(this.thread, this.course, [
      [0, k[1]], [1, k[3]], [1.2, k[5]], [1.26, k[5] + 0.01], [1.36, k[6]], [1 + HIT, k[7]],
      [1.55, k[8]], [1.66, k[9]], [1.8, k[10]], [1.92, k[11]], [2, k[k.length - 2]], [3, path.length],
    ]);

    const open = easeOut(seg(build, 0, 0.55));
    this.rope.at(0, 0, 0).size((FIELD + 0.16) * open, 0.14, (FIELD + 0.16) * open, 0.05);
    this.field.at(0, 0.02, 0).size(FIELD * open, 0.16, FIELD * open, 0.03);
    this.rings.forEach((ring, i) => {
      const d = FIELD * (i ? 0.44 : 0.72) * easeOut(seg(build, 0.15 + i * 0.12, 0.7 + i * 0.12));
      ring.at(0, 0.024 + i * 0.004, 0).size(d, 0.16, d, 0.01);
    });
    const roll = easeInOut(seg(build, 0.4, 0.75));
    this.pitch.at(0, 0.07, 0).size(0.56 * roll, 0.1, 3.0 * roll, 0.02);
    this.creases.forEach((crease, i) => crease.at(0, 0.122, (i ? 1 : -1) * (BAT - 0.14)).size(0.56 * roll, 0.012, 0.04, 0.004));
    this.stumps.forEach((stump, i) => {
      const e = backOut(stagger(seg(build, 0.6, 0.95), i, 6), 1.6);
      stump.at(((i % 3) - 1) * 0.085, 0.12 + 0.21 * e, (i < 3 ? -1 : 1) * BAT).size(0.045 * clamp(e), 0.42 * e, 0.045 * clamp(e), 0.01);
    });
    this.bails.forEach((bail, i) => bail.at(0, 0.55, (i ? 1 : -1) * BAT).size(0.2 * seg(build, 0.9, 1), 0.03, 0.04, 0.01));

    // The crowd stands up as the ball passes over.
    const ball = Math.atan2(this.bead.x, this.bead.z);
    const cheer = seg(p, HIT, HIT + 0.06);
    this.seats.forEach(({ item, tier, at, tint }) => {
      const a = ARC.from + at * ARC.sweep;
      const e = easeOut(stagger(seg(build, 0.1, 1), Math.abs(at - 0.5) * 2 + tier * 0.25, 1.9, 0.6));
      const wave = cheer * Math.max(0, Math.cos((a - ball) * 1)) ** 6;
      const idle = cheer * 0.06 * Math.max(0, Math.sin(tick.time * 5 + a * 3 + tier));
      const r = FIELD / 2 + 0.36 + tier * 0.31;
      const h = (0.26 + tier * 0.3) * e + (wave * 0.34 + idle) * e;
      item.at(Math.sin(a) * r, h / 2 - 0.05, Math.cos(a) * r);
      item.size(((r * ARC.sweep) / (SEATS - 1)) * 0.86, h, 0.28 * smooth(seg(e, 0, 0.3)), 0.03).turn(0, a, 0);
      const base = tint === 0 ? WHITE : tint < 3 ? SILVER : tint < 6 ? STEEL : SUIT;
      item.mix(base, tint < 6 ? WHITE : LACQUER, clamp(wave * 1.1));
    });

    this.lamps.forEach(({ post, panel }, i) => {
      const a = [2.05, 2.72, 3.56, 4.23][i], r = FIELD / 2 + 1.62;
      const e = easeOut(seg(build, 0.45 + i * 0.08, 0.8 + i * 0.06));
      const x = Math.sin(a) * r, z = Math.cos(a) * r, h = 2.35 * e;
      post.at(x, h / 2, z).size(0.09, h, 0.09, 0.02);
      panel.at(x, h + 0.1, z).grow(0.74, 0.42, 0.1, smooth(seg(e, 0.2, 0.6))).turn(0.42, a + Math.PI, 0);
      panel.bevel = 0.03;
      panel.glow = 0.95 * smooth(seg(build, 0.86 + i * 0.03, 0.92 + i * 0.02));
    });

    // Bowling machine behind one wicket, batting arm in front of the other.
    const m = backOut(seg(build, 0.7, 1), 1.2);
    this.bowler.box.at(0, 0.12 + 0.36 * m, -BAT - 0.66).grow(0.56, 0.72, 0.5, clamp(m));
    this.bowler.box.bevel = 0.06;
    const fire = hump(seg(p, 0.16, 0.3));
    this.bowler.wheels.forEach((wheel, i) => {
      wheel.at((i ? 1 : -1) * 0.17, 1.02 * clamp(m), -BAT - 0.54).size(0.4 * clamp(m), 0.15, 0.4 * clamp(m), 0.03).turn(0, 0, Math.PI / 2);
      wheel.glow = fire * 0.6;
    });
    const swing = lerp(-1.15, 1.5, easeInOut(seg(p, HIT - 0.07, HIT + 0.05)));
    const bx = 0.4, by = 1.0 * clamp(m), bz = BAT - 0.3;
    this.rig.foot.at(bx + 0.12, by / 2 + 0.06, bz).size(0.17 * clamp(m), by, 0.17, 0.03);
    this.rig.grip.at(bx, by + 0.08, bz).size(0.28 * clamp(m), 0.28 * clamp(m), 0.28 * clamp(m), 0.14);
    const reach = 0.54;
    this.rig.bat.at(bx - 0.24, by + 0.08 - Math.cos(swing) * reach, bz - Math.sin(swing) * reach)
      .grow(0.27, 0.86, 0.1, clamp(m)).turn(swing, 0, 0);
    this.rig.bat.bevel = 0.03;

    // Scoreboard: match data, team details, dynamic content.
    const s = easeOut(seg(build, 0.5, 0.95));
    const sy = 2.0 * s, sz = -FIELD / 2 - 1.55;
    this.board.at(0, sy, sz).size(3.1 * s, 1.5 * s, 0.16, 0.05);
    this.legs.forEach((leg, i) => leg.at((i ? 1 : -1) * 1.1, sy / 2, sz - 0.05).size(0.12, sy, 0.12, 0.03));
    this.checks.forEach(({ lamp, text, score }, i) => {
      const y = sy + (1 - i) * 0.42 * s;
      const pass = seg(p, 0.5 + i * 0.12, 0.56 + i * 0.12);
      const pop = 1 + hump(pass) * 0.7;
      lamp.at(-1.24 * s, y, sz + 0.1).size(0.24 * s * pop, 0.24 * s * pop, 0.1, 0.05).mix(SUIT, LACQUER, smooth(pass));
      lamp.glow = smooth(pass) * 0.9;
      text.at((-0.98 + (0.52 - i * 0.1)) * s, y, sz + 0.09).size((1.04 - i * 0.2) * s, 0.13 * s, 0.05, 0.02).mix(SUIT, STEEL, 0.6);
      const w = 1.0 * easeOut(pass);
      score.at((1.36 - w / 2) * s, y, sz + 0.09).size(w * s, 0.2 * s, 0.06, 0.03).mix(STEEL, WHITE, pass);
      score.glow = pass * 0.75;
      score.finish = MATTE;
    });
  }
}
