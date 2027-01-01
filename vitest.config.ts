import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const r = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@arcane/schema': r('./packages/schema/src/index.ts'),
      '@arcane/core': r('./packages/core/src/index.ts'),
      '@arcane/sim': r('./packages/sim/src/index.ts'),
      '@arcane/renderer': r('./packages/renderer/src/index.ts'),
      '@arcane/cli': r('./packages/cli/src/index.ts'),
    },
  },
  test: {
    include: ['packages/**/tests/**/*.test.ts', 'apps/**/tests/**/*.test.ts'],
    environment: 'node',
    passWithNoTests: true,
  },
});
