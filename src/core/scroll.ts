import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { live } from './env';

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

/** Smooth wheel scrolling. Touch devices keep their native scroll; plain pages do without it. */
export const lenis = live ? new Lenis({ lerp: 0.11, autoRaf: false }) : null;

/** Everything on the page moves on one clock: scroll first, then DOM timelines, then the 3D world. */
export const startClock = (): void => {
  gsap.ticker.lagSmoothing(0);
  if (!lenis) return;
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000), false, true);
};

interface Landing {
  /** Jump there without travelling. */
  immediate?: boolean;
  /** Pinned progress (0..1) to stop at, instead of the section's own `data-land`. */
  at?: number;
}

/** Scroll to a section, landing where its scene is already assembled and its text is readable. */
export const goTo = (target: HTMLElement, { immediate = false, at }: Landing = {}): void => {
  let top = target.getBoundingClientRect().top + scrollY;
  if (document.documentElement.classList.contains('live')) {
    const screens = parseFloat(target.dataset.land ?? '0');
    top += at === undefined ? screens * innerHeight : at * (target.offsetHeight - innerHeight);
  }
  if (lenis) lenis.scrollTo(top, { duration: 1.6, force: true, immediate });
  else scrollTo({ top });
};

export { gsap, ScrollTrigger };
