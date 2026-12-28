import type { StageFactory } from './stage.ts';
import { createStudio } from './studio.ts';
import { createTexelTest } from './texelTest.ts';

export const STAGES: Readonly<Record<string, StageFactory>> = {
  studio: createStudio,
  texel: createTexelTest,
};
