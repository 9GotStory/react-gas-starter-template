/**
 * Dedicated output folder (inside `frontend/`) for the bundle Playwright builds and previews.
 * It is built against the mock API path, so it must stay separate from the deployable
 * `frontend/dist/` that `npm run build` produces with the real `VITE_GAS_API_URL`.
 */
export const E2E_BUNDLE_DIR_NAME = 'dist-e2e';

/** Repository-root-relative path of the E2E bundle. */
export const E2E_BUNDLE_DIR = `frontend/${E2E_BUNDLE_DIR_NAME}`;
