import { gsap } from '../core/scroll';

interface Score {
  tl: gsap.core.Timeline;
  /** The moment the section lets go of the screen. */
  end: number;
  /** Turns pinned progress (0..1) into a position on the timeline. */
  pinned: (progress: number) => number;
}

/**
 * One scrubbed timeline per section, measured in screens of scrolling:
 * 0 the section enters at the bottom, 1 it is pinned, `end` it lets go, `end + 1` it is gone.
 */
export const score = (section: HTMLElement): Score => {
  const end = section.offsetHeight / innerHeight;
  const tl = gsap.timeline({
    defaults: { ease: 'power3.out', duration: 0.4 },
    scrollTrigger: { trigger: section, start: 'top bottom', end: 'bottom top', scrub: true },
  });
  tl.set({}, {}, end + 1); // keeps one second equal to one screen
  return { tl, end, pinned: (progress) => 1 + progress * (end - 1) };
};

/** Opacity of text whose turn in the scene has not come yet. Each ground sets its own in tokens.css. */
export const waiting = (el: HTMLElement): number => Number(getComputedStyle(el).getPropertyValue('--wait'));

/*
 * Hidden text uses opacity alone, never `visibility`, so screen readers and the Tab key can
 * still reach it. `pointerEvents` keeps the mouse from hitting links nobody can see yet.
 */
export const rise = (tl: gsap.core.Timeline, targets: gsap.TweenTarget, at: number, stagger = 0.06, y = 70): void => {
  tl.fromTo(targets, { y, opacity: 0, pointerEvents: 'none' }, { y: 0, opacity: 1, pointerEvents: 'auto', stagger }, at);
};

export const lift = (tl: gsap.core.Timeline, targets: gsap.TweenTarget, at: number, stagger = 0.012): void => {
  tl.to(targets, { y: -46, opacity: 0, pointerEvents: 'none', duration: 0.16, stagger, ease: 'power1.in' }, at);
};
