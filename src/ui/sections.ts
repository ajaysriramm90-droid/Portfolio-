import { FLOORS, SECOND_HALF } from '../core/beats';
import { lift, rise, score, waiting } from './score';
import { lockIn, shearOut, sliceHeading } from './slices';
import { splitWords } from './words';

type Animate = (section: HTMLElement, compact: boolean) => void;

const timeline: Animate = (section) => {
  const { tl, end } = score(section);
  const heading = sliceHeading(section.querySelector('h2')!);
  const intro = section.querySelector('.timeline__head p');
  lockIn(tl, heading, 0.3, 0.7);
  rise(tl, intro, 0.6);
  shearOut(tl, heading, end - 0.18, 0.24);
  lift(tl, intro, end - 0.16);
};

const project: Animate = (section, compact) => {
  const { tl, end, pinned } = score(section);
  const heading = sliceHeading(section.querySelector('h3')!);
  const [first, second] = section.querySelectorAll<HTMLElement>('.project__points p');
  const kind = section.querySelector('.project__kind');
  const tools = section.querySelectorAll('.tools li');
  const link = section.querySelector('.link');
  const [from, to] = SECOND_HALF.map(pinned);

  lockIn(tl, heading, 0.28, 0.7);
  rise(tl, [kind, first], 0.54, 0.05);
  rise(tl, tools, 0.68, 0.025, 40);
  rise(tl, link, 0.8, 0, 40);
  if (compact) {
    // Small screens have room for one paragraph at a time.
    tl.to(first, { y: -14, opacity: 0, duration: 0.18, ease: 'power1.in' }, from);
    tl.fromTo(second, { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.24 }, from + 0.16);
  } else {
    // The second paragraph waits in lighter ink until its half of the scene begins.
    const words = splitWords(second);
    rise(tl, second, 0.62);
    tl.fromTo(words, { opacity: waiting(section) }, { opacity: 1, duration: 0.12, stagger: (to - from - 0.12) / words.length, ease: 'none' }, from);
  }

  shearOut(tl, heading, end - 0.1, 0.3);
  lift(tl, [kind, compact ? second : [first, second], ...tools, link].flat(), end - 0.08);
};

const internships: Animate = (section, compact) => {
  const { tl, end, pinned } = score(section);
  const heading = sliceHeading(section.querySelector('h2')!);
  const columns = [...section.querySelectorAll<HTMLElement>('.intern')];
  lockIn(tl, heading, 0.3, 0.68);

  // The two columns arrive from opposite directions and keep drifting past each other.
  const drift = Math.min(26, innerHeight * 0.018);
  columns.forEach((column, c) => {
    const way = c ? -1 : 1;
    tl.fromTo(column, { y: way * 180, opacity: 0 }, { y: compact ? 0 : way * drift, opacity: 1, duration: 0.5 }, 0.5);
    if (!compact) tl.to(column, { y: way * -drift, duration: end - 1.1, ease: 'none' }, 1);

    const points = column.querySelectorAll('li');
    points.forEach((point, i) => {
      const at = pinned(FLOORS[i]);
      if (compact) {
        if (i) tl.fromTo(point, { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.16 }, at - 0.2);
        if (points[i + 1]) tl.to(point, { y: -18, opacity: 0, duration: 0.1, ease: 'power1.in' }, pinned(FLOORS[i + 1]) - 0.27);
      } else {
        tl.fromTo(point, { opacity: waiting(section), '--mark': 0 }, { opacity: 1, '--mark': 1, duration: 0.22, ease: 'power1.out' }, at - 0.16);
      }
    });
  });

  shearOut(tl, heading, end - 0.18, 0.24);
  lift(tl, columns, end - 0.08);
};

const certificates: Animate = (section, compact) => {
  const { tl, end } = score(section);
  const heading = sliceHeading(section.querySelector('h2')!);
  const list = section.querySelector('.certificates__list')!;
  lockIn(tl, heading, 0.28, 0.7);
  if (compact) rise(tl, list, 0.6);
  else rise(tl, list.children, 0.5, 0.045);
  shearOut(tl, heading, end - 0.1, 0.3);
  lift(tl, compact ? list : list.children, end - 0.08);
};

const contact: Animate = (section) => {
  const { tl } = score(section);
  lockIn(tl, sliceHeading(section.querySelector('h2')!), 0.36, 0.72);
  rise(tl, section.querySelectorAll('.contact__copy > p, .contact__mail, .contact__links li'), 0.62, 0.05);
  rise(tl, section.querySelector('.footer'), 1.1, 0, 20);
};

/** Every section after the stack, by its `data-scene` name. Projects share one score. */
const SCORES: Record<string, Animate> = { timeline, internships, certificates, contact };

export const animateSection: Animate = (section, compact) => {
  const animate = section.classList.contains('project') ? project : SCORES[section.dataset.scene!];
  animate?.(section, compact);
};
