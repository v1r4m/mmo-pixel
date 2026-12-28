import { createCamp } from './camper.ts';
import { createLights } from './lights.ts';
import { createMarket } from './market.ts';
import { createMaterials } from './materials.ts';
import { createOverlook } from './overlook.ts';
import { createParts } from './parts.ts';
import { createPeople } from './people.ts';
import { createSigns } from './signs.ts';
import type { StageFactory } from './stage.ts';
import { createStudio } from './studio.ts';
import { createTexelTest } from './texelTest.ts';
import { createWater } from './water.ts';

export const STAGES: Readonly<Record<string, StageFactory>> = {
  camper: createCamp,
  lights: createLights,
  market: createMarket,
  materials: createMaterials,
  overlook: createOverlook,
  parts: createParts,
  people: createPeople,
  signs: createSigns,
  studio: createStudio,
  texel: createTexelTest,
  water: createWater,
};
