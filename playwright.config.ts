// Playwright runs tests/integration/ against dist-single/index.html, opened from
// disk: no dev server and no port (npm run test:e2e builds it first).
import { defineConfig } from '@playwright/test';
// Every check uses the Chrome of this computer, or the browser PAGE_SHOT_BROWSER names.
const named = process.env.PAGE_SHOT_BROWSER;

export default defineConfig({
  testDir: 'tests/integration',
  // Every test opens its own page, so they run side by side.
  fullyParallel: true, workers: process.env.CI ? 1 : 4,
  forbidOnly: !!process.env.CI,
  use: {
    viewport: { width: 1280, height: 720 },
    launchOptions: {
      ...(named ? { executablePath: named } : { channel: 'chrome' }),
      // WebGL in software (SwiftShader), so a check draws the same with a GPU or none. For checks only.
      args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'],
    },
  },
});
