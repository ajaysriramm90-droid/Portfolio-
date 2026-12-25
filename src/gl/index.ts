import { live } from '../core/env';
import type { Scene } from './scene';
import { Certificates } from './scenes/certificates';
import { Contact } from './scenes/contact';
import { Cricket } from './scenes/cricket';
import { Diagnosis } from './scenes/diagnosis';
import { Finance } from './scenes/finance';
import { Hospital } from './scenes/hospital';
import { Internships } from './scenes/internships';
import { Inventory } from './scenes/inventory';
import { Shop } from './scenes/shop';
import { Timeline } from './scenes/timeline';
import { Tower } from './scenes/tower';
import { World } from './world';

/** Every `data-scene` name in index.html and the class that draws it. */
const SCENES: Record<string, new (section: HTMLElement) => Scene> = {
  tower: Tower,
  timeline: Timeline,
  shop: Shop,
  hospital: Hospital,
  finance: Finance,
  inventory: Inventory,
  diagnosis: Diagnosis,
  cricket: Cricket,
  internships: Internships,
  certificates: Certificates,
  contact: Contact,
};

/** Plain pages keep the printed portrait, and small ones keep the timeline as a list. */
const wanted = (name: string): boolean => live || (name !== 'tower' && (name !== 'timeline' || innerWidth > 1000));

export const createWorld = (canvas: HTMLCanvasElement, portrait: HTMLImageElement): Promise<World | null> =>
  World.create(canvas, portrait, () =>
    [...document.querySelectorAll<HTMLElement>('[data-scene]')]
      .filter((section) => wanted(section.dataset.scene!))
      .map((section) => new SCENES[section.dataset.scene!](section)),
  );
