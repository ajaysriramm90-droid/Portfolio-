const LAYERS = 5;
const side = (i: number): number => (i % 2 ? 1 : -1);

/**
 * Cuts a heading into five horizontal layers that can slide on their own.
 * The real text stays in place for screen readers and selection.
 */
export const sliceHeading = (heading: HTMLElement): HTMLElement[] => {
  if (heading.classList.contains('slices')) return [...heading.querySelectorAll<HTMLElement>('.slices__layer')];
  const text = heading.innerHTML;
  const label = document.createElement('span');
  label.className = 'slices__text';
  label.innerHTML = text;
  const layers = Array.from({ length: LAYERS }, (_, i) => {
    const layer = document.createElement('span');
    layer.className = 'slices__layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.setProperty('--i', String(i));
    layer.innerHTML = text;
    return layer;
  });
  heading.replaceChildren(label, ...layers);
  heading.classList.add('slices');
  return layers;
};

/** Slides the layers in from alternate sides until they lock into the finished word. */
export const lockIn = (tl: gsap.core.Timeline, layers: HTMLElement[], at: number, length: number): void => {
  tl.fromTo(
    layers,
    { x: (i) => side(i) * innerWidth * 0.46 * (1 - i * 0.07), opacity: 0 },
    { x: 0, opacity: 1, duration: length * 0.78, stagger: length * 0.055, ease: 'power3.out' },
    at,
  );
};

/** The reverse: the word shears apart and leaves on both sides. */
export const shearOut = (tl: gsap.core.Timeline, layers: HTMLElement[], at: number, length: number): void => {
  tl.to(
    layers,
    { x: (i) => side(i) * innerWidth * -0.44, opacity: 0, duration: length * 0.8, stagger: length * 0.05, ease: 'power2.in' },
    at,
  );
};
