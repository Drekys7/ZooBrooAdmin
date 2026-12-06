import { defineConfig } from 'vitest/config'

// Security-rules tests. They need the Firebase emulators: run them with `npm run test:rules`.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/rules/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
})
