import { defineConfig } from 'vitest/config'

// One browser at a time: e2e files share nothing and Chrome is heavy.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/e2e/**/*.test.ts'],
    testTimeout: 20_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
})
