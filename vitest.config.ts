import { defineConfig } from 'vitest/config'

export default defineConfig({
  define: { __TEST__: 'true', __DEV__: 'false' },
  test: {
    environment: 'happy-dom',
    include: ['test/unit/**/*.test.ts'],
  },
})
