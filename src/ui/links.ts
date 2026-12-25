import { STOPS } from '../core/beats';
import { goTo } from '../core/scroll';

/** On screen, and not faded out by itself or anything around it. */
const isReadable = (el: HTMLElement): boolean => {
  const { top, bottom } = el.getBoundingClientRect();
  if (top < 0 || bottom > innerHeight) return false;
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    if (Number(getComputedStyle(node).opacity) < 0.9) return false;
  }
  return true;
};

/** In-page links, shared links and the Tab key all bring a scene to a moment where it can be read. */
export const initLinks = (closeMenu: () => void): void => {
  document.addEventListener('click', (e) => {
    const link = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    const target = link && document.getElementById(link.hash.slice(1));
    if (!link || !target || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    closeMenu(); // first, because it also unlocks scrolling
    history.pushState(null, '', link.hash);
    goTo(target);
    target.tabIndex = -1; // the next Tab continues from here
    target.focus({ preventScroll: true });
  });

  // A shared link such as /#hospital. A reload keeps the position the browser restores.
  const linked = document.getElementById(location.hash.slice(1));
  const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  if (linked && visit?.type === 'navigate') {
    const land = (): void => { requestAnimationFrame(() => goTo(linked, { immediate: true })); };
    if (document.readyState === 'complete') land(); else addEventListener('load', land, { once: true });
  }

  // Tabbing to a link whose scene has not been scrolled into place yet.
  document.addEventListener('focusin', ({ target }) => {
    const link = target as HTMLElement;
    const section = link.matches('main a:focus-visible') && link.closest<HTMLElement>('[data-land], #top');
    if (!section) return;
    requestAnimationFrame(() => {
      if (isReadable(link)) return;
      const stop = [...document.querySelectorAll('[data-stop]')].indexOf(link.parentElement!);
      goTo(section, { immediate: true, at: stop < 0 ? undefined : STOPS[stop] + 0.06 });
    });
  });
};
