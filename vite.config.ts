import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// The app reads its own version for analytics' `app_version` (src/analytics.ts).
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  test: {
    environment: 'node',
    // Several cards share this Mac: a test that takes half a second alone can pass vitest's 5 s default there.
    testTimeout: 30_000,
    include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'],
  },
});
