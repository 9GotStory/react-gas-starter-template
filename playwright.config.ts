import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { E2E_BUNDLE_DIR, E2E_BUNDLE_DIR_NAME } from './tests/e2e/bundleDir';
import { MOCK_GAS_API_PATH } from './tests/fixtures/items';

const PREVIEW_HOST = '127.0.0.1';
const PREVIEW_PORT = 4173;
const PREVIEW_URL = `http://${PREVIEW_HOST}:${PREVIEW_PORT}`;

const skipBuild =
  process.env.PLAYWRIGHT_SKIP_BUILD === '1' || process.env.PLAYWRIGHT_SKIP_BUILD === 'true';

if (skipBuild && !existsSync(resolve(process.cwd(), E2E_BUNDLE_DIR, 'index.html'))) {
  throw new Error(
    `PLAYWRIGHT_SKIP_BUILD is enabled, but ${E2E_BUNDLE_DIR}/index.html was not found. Run "npm run test:e2e" once without it, or download the frontend-dist artifact into ${E2E_BUNDLE_DIR}/ first.`,
  );
}

const webServerEnv: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) {
  if (typeof value === 'string') {
    webServerEnv[key] = value;
  }
}
webServerEnv.VITE_GAS_API_URL = MOCK_GAS_API_PATH;

// Build and preview a dedicated mock-API bundle so E2E never overwrites the deployable frontend/dist/.
const previewCommand = `npm --workspace=frontend run preview -- --outDir ${E2E_BUNDLE_DIR_NAME} --host ${PREVIEW_HOST} --port ${PREVIEW_PORT} --strictPort`;
const webServerCommand = skipBuild
  ? previewCommand
  : `npm --workspace=frontend run build -- --outDir ${E2E_BUNDLE_DIR_NAME} && ${previewCommand}`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: PREVIEW_URL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: webServerCommand,
    url: PREVIEW_URL,
    env: webServerEnv,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
