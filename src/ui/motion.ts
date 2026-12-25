import { LAYOUT } from '../core/env';
import { gsap, ScrollTrigger } from '../core/scroll';
import { animateSection } from './sections';
import { animateAbout, animateHero, animateLayer } from './tower';

type Job = () => void;

/** Runs jobs one at a time and leaves room for frames in between. Returns a way to stop. */
const inTurn = (jobs: Job[]): (() => void) => {
  let timer = 0;
  const next = (): void => {
    jobs.shift()?.();
    if (jobs.length) timer = window.setTimeout(next, 16);
  };
  timer = window.setTimeout(next);
  return () => clearTimeout(timer);
};

/**
 * GSAP prepares a tween the first time it plays, which can cost a frame when a whole section
 * starts at once. Playing a timeline to its end and back does that ahead of time. Nothing is
 * painted in between.
 */
const rehearse = (): Job[] =>
  ScrollTrigger.getAll().flatMap(({ animation }) => animation ?? []).map((animation) => () => {
    const at = animation.progress();
    animation.progress(1, true).progress(at, true);
  });

/**
 * All text motion. The hero is ready at once, and the other sections follow between frames,
 * nearest first. It is rebuilt when the layout switches, and `revert()` undoes everything.
 */
export const initMotion = (): gsap.MatchMedia => {
  const media = gsap.matchMedia();
  media.add({ ...LAYOUT, always: 'all' }, (context) => {
    animateHero();
    const distance = (el: Element): number => Math.abs(el.getBoundingClientRect().top);
    const jobs = [...document.querySelectorAll<HTMLElement>('.about, .layer, .act[data-scene]:not(.tower)')]
      .map((section) => ({ section, away: distance(section) }))
      .sort((a, b) => a.away - b.away)
      .map(({ section }): Job => () => {
        context.add(() => {
          if (section.matches('.about')) animateAbout();
          else if (section.matches('.layer')) animateLayer(section);
          else animateSection(section, Boolean(context.conditions?.compact));
        });
      });
    jobs.push(() => jobs.push(...rehearse()));
    return inTurn(jobs);
  });
  return media;
};
