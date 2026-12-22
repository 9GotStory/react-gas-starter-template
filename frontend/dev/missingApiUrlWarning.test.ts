// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createMissingApiUrlWarningPlugin } from './missingApiUrlWarning';

function runBuildStart(configuredApiUrl: string): string[] {
  const warnings: string[] = [];
  const plugin = createMissingApiUrlWarningPlugin(configuredApiUrl);
  const hook = plugin.buildStart;
  if (typeof hook !== 'function') {
    throw new Error('Expected a buildStart hook');
  }
  hook.call({ warn: (message: string) => warnings.push(message) } as never, {} as never);
  return warnings;
}

describe('missing VITE_GAS_API_URL build warning', () => {
  it('applies to production builds only, never to the dev server', () => {
    expect(createMissingApiUrlWarningPlugin('').apply).toBe('build');
  });

  it('warns that the bundle cannot reach a GAS API when VITE_GAS_API_URL is unset or blank', () => {
    for (const blank of ['', '   ']) {
      const warnings = runBuildStart(blank);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toMatch(/VITE_GAS_API_URL is not set/);
      expect(warnings[0]).toMatch(/CONFIG_MISSING/);
    }
  });

  it('stays silent when an absolute GAS URL or a relative API path is configured', () => {
    expect(runBuildStart('https://script.google.com/macros/s/example/exec')).toEqual([]);
    expect(runBuildStart('/api/gas')).toEqual([]);
  });
});
