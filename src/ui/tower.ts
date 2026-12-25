import { gsap } from '../core/scroll';
import { lift, rise, score } from './score';
import { lockIn, shearOut, sliceHeading } from './slices';
import { splitWords } from './words';

/**
 * The name comes apart in the same five layers as the portrait block. Start values are spelled
 * out, because this can begin while the entrance is still playing.
 */
export const animateHero = (): void => {
  const shear = (by: () => number) => (i: number): number => (i % 2 ? 1 : -1) * by();

  gsap.timeline({
    defaults: { ease: 'power2.in', duration: 1 },
    scrollTrigger: { trigger: '.hero', start: 'top top', end: () => `+=${innerHeight * 0.92}`, scrub: true, invalidateOnRefresh: true },
  })
    .fromTo('.hero__name .cut', { x: 0 }, { x: shear(() => innerWidth * 1.02), stagger: 0.03 }, 0.16)
    .fromTo('.hero__portrait .cut', { x: 0 }, { x: shear(() => innerWidth * 0.1), ease: 'sine.inOut' }, 0.16)
    .fromTo('.hero__intro > *', { y: 0, opacity: 1, pointerEvents: 'auto' }, { y: 60, opacity: 0, pointerEvents: 'none', duration: 0.35, ease: 'power1.in', stagger: 0.05 }, 0.12);
};

/** The statement fills with ink word by word, and the score fills its ten slabs. */
export const animateAbout = (): void => {
  const words = splitWords(document.querySelector<HTMLElement>('.about__statement')!);
  gsap.timeline({ scrollTrigger: { trigger: '.about', start: 'top 62%', end: 'top -58%', scrub: true } })
    .fromTo(words, { opacity: 0.5 }, { opacity: 1, stagger: 0.1, duration: 0.25, ease: 'none' }, 0)
    .fromTo('.about__more', { y: 50, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ease: 'power2.out' }, 0.45)
    .fromTo('.facts > *', { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, stagger: 0.12, ease: 'power2.out' }, 0.7);

  const gauge = document.querySelector<HTMLElement>('[data-gauge]')!;
  const points = Number(gauge.dataset.gauge);
  gsap.timeline({ scrollTrigger: { trigger: '.about', start: 'top 5%', end: 'top -72%', scrub: true } })
    .fromTo(gauge.children, { '--fill': 0 }, {
      '--fill': (i: number) => Math.min(Math.max(points - i, 0), 1), stagger: 0.12, duration: 0.3, ease: 'none',
    });

  // It is gone before it would reach the header.
  gsap.fromTo('.about__pin', { opacity: 1 }, {
    opacity: 0, ease: 'power1.in', immediateRender: false,
    scrollTrigger: { trigger: '.stack', start: 'top 104%', end: 'top 88%', scrub: true },
  });
};

/** One layer of the stack. Its name locks together as the ground slides in and shears apart as it leaves. */
export const animateLayer = (layer: HTMLElement): void => {
  const { tl, end } = score(layer);
  const name = sliceHeading(layer.querySelector('h3')!);
  const copy = layer.querySelectorAll('.layer__lead, .tools li');
  lockIn(tl, name, 0.24, 0.72);
  rise(tl, copy, 0.56, 0.03);
  shearOut(tl, name, end + 0.02, 0.36);
  lift(tl, copy, end + 0.04);
};
