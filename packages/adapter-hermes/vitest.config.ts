import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 20_000,
    hookTimeout: 20_000,
    reporters: ['default'],
    // Scenarios spawn subprocesses; run sequentially to avoid port/file races.
    fileParallelism: false,
  },
});
