import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['{apps,packages}/*/test/**/*.test.ts', 'tools/test/**/*.test.ts'] },
});
