import { lenis, ScrollTrigger } from '../core/scroll';

/** Tone switching, scroll progress in the logo, current link and the phone menu. Returns a way to close the menu. */
export const initHeader = (): (() => void) => {
  const root = document.documentElement;
  const header = document.querySelector<HTMLElement>('[data-header]')!;
  const fill = header.querySelector<SVGRectElement>('[data-mark-fill]')!;
  const links = [...header.querySelectorAll<HTMLAnchorElement>('.nav a')];
  const button = header.querySelector<HTMLButtonElement>('.menu-button')!;
  const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!;

  // Which ground is under the header, and which link it belongs to. Measured on refresh only.
  let grounds: { top: number; tone: string; color: string }[] = [];
  let targets: { top: number; link: HTMLAnchorElement }[] = [];
  let middle = 0;
  let height = 0;
  const measure = (): void => {
    const topOf = (el: Element): number => el.getBoundingClientRect().top + scrollY;
    grounds = [...document.querySelectorAll<HTMLElement>('main [data-tone]')].map((el) => ({
      top: topOf(el), tone: el.dataset.tone!, color: getComputedStyle(el).getPropertyValue('--ground').trim(),
    }));
    middle = header.offsetHeight / 2;
    height = innerHeight;
    targets = links.map((link) => ({ top: topOf(document.querySelector(link.hash)!), link }));
  };

  let tone = '';
  let current: HTMLAnchorElement | null = null;
  const update = (y: number): void => {
    const ground = grounds.findLast((g) => g.top <= y + middle) ?? grounds[0];
    if (ground && ground.tone !== tone) {
      tone = ground.tone;
      header.dataset.tone = tone;
      themeColor.content = ground.color;
    }
    const active = targets.findLast((t) => t.top <= y + height * 0.4)?.link ?? null;
    if (active !== current) {
      current?.removeAttribute('aria-current');
      active?.setAttribute('aria-current', 'true');
      current = active;
    }
  };

  ScrollTrigger.create({
    start: 0,
    end: 'max',
    onRefresh: () => { measure(); update(scrollY); },
    onUpdate: (self) => {
      fill.setAttribute('height', String(self.progress * 40));
      update(self.scroll());
      header.classList.toggle('is-reading', self.direction > 0 && self.scroll() > height * 0.3);
    },
  });

  const toggle = (open: boolean): void => {
    root.classList.toggle('menu-open', open);
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? 'Close' : 'Menu';
    if (open) lenis?.stop(); else lenis?.start();
  };
  button.addEventListener('click', () => toggle(button.getAttribute('aria-expanded') !== 'true'));
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && root.classList.contains('menu-open')) { toggle(false); button.focus(); }
  });

  return () => { if (root.classList.contains('menu-open')) toggle(false); };
};
