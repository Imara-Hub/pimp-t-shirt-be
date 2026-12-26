import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Load the same graphql build Node loads in production (index.js). Without this, Vite gives
    // our code index.mjs while Yoga gets index.js: two GraphQLError classes, and instanceof fails.
    alias: [{ find: /^graphql$/, replacement: 'graphql/index.js' }],
  },
  test: {
    include: ['src/**/*.test.ts'],
    globalSetup: ['src/test/global-setup.ts'],
    hookTimeout: 120_000,
    // PIN hashing (bcryptjs, pure JS) is slow when every test file runs at once.
    testTimeout: 20_000,
    restoreMocks: true,
    env: {
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb://placeholder-set-by-global-setup',
      JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long',
      ONLINE_SHOP_API_KEY: 'test-only-online-shop-key-0123456789abcdef',
    },
  },
});
