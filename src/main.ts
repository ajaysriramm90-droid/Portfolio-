import { live } from './core/env';
import { gsap, lenis, ScrollTrigger, startClock } from './core/scroll';
import { initHeader } from './ui/header';
import { initLinks } from './ui/links';
import { initMotion } from './ui/motion';

const root = document.documentElement;
const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

const motion = live ? initMotion() : null;

/** Back to plain sections, for browsers that promise WebGL2 and then cannot deliver it. */
const fallBack = (): void => {
  motion?.revert();
  lenis?.destroy();
  root.classList.remove('live', 'stage', 'gl');
  ScrollTrigger.refresh();
};

/** The 3D world loads after the first paint, and again whenever the browser hands back a lost GPU. */
const startWorld = async (): Promise<void> => {
  const canvas = document.querySelector<HTMLCanvasElement>('#world')!;
  const portrait = document.querySelector<HTMLImageElement>('[data-portrait]')!;
  const { createWorld } = await import('./gl');
  const world = await createWorld(canvas, portrait);
  if (!world) return fallBack();

  // Let the slabs finish sliding in before the 3D block takes their place.
  if (live && scrollY < innerHeight) await wait(Math.max(0, 1450 - performance.now()));

  const measure = (): void => world.measure();
  const draw = (time: number, delta: number): void => world.frame(time, delta / 1000);
  world.measure(); // the page may have changed while the 3D code was loading
  ScrollTrigger.addEventListener('refresh', measure);
  gsap.ticker.add(draw);
  gsap.ticker.add(() => root.classList.add('gl'), true);

  // Phones often take the GPU away from a page in the background. Everything on it is gone then.
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); // asks the browser to bring it back
    root.classList.remove('gl');
    ScrollTrigger.removeEventListener('refresh', measure);
    gsap.ticker.remove(draw);
    world.stop();
    canvas.addEventListener('webglcontextrestored', run, { once: true });
  }, { once: true });
};

const run = (): void => {
  startWorld().catch((error) => {
    console.error(error);
    fallBack();
  });
};

startClock();
initLinks(initHeader());
document.fonts.ready.then(() => ScrollTrigger.refresh());
run();
