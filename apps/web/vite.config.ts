import { URL, fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

function repoPath(relativePath: string): string {
  return fileURLToPath(new URL(relativePath, import.meta.url));
}

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/ArcaneW/' : '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@arcane/schema': repoPath('../../packages/schema/src/index.ts'),
      '@arcane/core': repoPath('../../packages/core/src/index.ts'),
      '@arcane/sim': repoPath('../../packages/sim/src/index.ts'),
      '@arcane/renderer': repoPath('../../packages/renderer/src/index.ts'),
    },
  },
  server: {
    fs: {
      allow: [repoPath('../..')],
    },
  },
}));
