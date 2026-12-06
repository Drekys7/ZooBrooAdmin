import { defineConfig } from 'vitest/config'

// Security-rules and Cloud Functions tests. They need the Firebase emulators: `npm run test:firebase`.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
})
