const root = document.documentElement;

/**
 * `live` is set by the small script in the page head. It turns on the long pinned sections.
 * Without it (reduced motion, no WebGL2) every section is one plain screen.
 */
export const live = root.classList.contains('live');

/** Phones and small tablets: lighter meshes, smaller shadow map, lower pixel ratio. */
const isSmall = (): boolean => Math.min(innerWidth, innerHeight) < 700;

/** Layout switches. Keep in step with the media queries in src/styles. */
export const LAYOUT = {
  /** Scene above, text below: phones and tablets held upright. */
  stacked: '(max-width: 820px) and (max-aspect-ratio: 1/1)',
  /** One paragraph, bullet or certificate at a time: every small screen. */
  compact: '(max-width: 820px), (max-height: 539.98px)',
} as const;

export type Tier = 'high' | 'low';

export const deviceTier = (): Tier => {
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return isSmall() || cores <= 4 || memory <= 4 ? 'low' : 'high';
};
