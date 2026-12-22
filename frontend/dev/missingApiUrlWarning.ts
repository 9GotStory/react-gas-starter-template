import type { Plugin } from 'vite';

/**
 * Build-only (`apply: 'build'`) Vite plugin that warns when a production bundle is built
 * without `VITE_GAS_API_URL`. The build still succeeds so the unconnected `Base Template`
 * keeps passing its offline Verification Gate, but such a bundle fails every API call with
 * `CONFIG_MISSING` and must never be deployed.
 */
export function createMissingApiUrlWarningPlugin(configuredApiUrl: string): Plugin {
  return {
    name: 'react-gas-missing-api-url-warning',
    apply: 'build',
    buildStart() {
      if (configuredApiUrl.trim()) {
        return;
      }
      this.warn(
        'VITE_GAS_API_URL is not set: every API call from this bundle will fail with CONFIG_MISSING. ' +
          'Expected in the unconnected Base Template; in a Connected Project set it to the Web App /exec URL ' +
          '(frontend/.env or the build environment) before deploying frontend/dist/.',
      );
    },
  };
}
