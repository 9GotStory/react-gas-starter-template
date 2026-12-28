import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Lints with the workspace's real config, so a config that drops the rule fails here too. */
async function lint(workspace, file, code) {
  const cwd = resolve(repoRoot, workspace);
  const [result] = await new ESLint({ cwd }).lintText(code, { filePath: resolve(cwd, file) });
  expect(result.messages.filter((message) => message.fatal)).toEqual([]);
  return result.messages
    .filter((message) => message.ruleId === 'architecture/feature-boundaries')
    .map((message) => message.messageId);
}

describe.each([
  { workspace: 'frontend', entry: 'src/App.tsx', shared: 'src/lib/sample.ts' },
  { workspace: 'backend', entry: 'src/main.ts', shared: 'src/shared/sample.ts' },
])('Feature Module boundaries in $workspace (ARCH-5)', ({ workspace, entry, shared }) => {
  it('lets files directly in src/ use a feature only through its index.ts', async () => {
    expect(await lint(workspace, entry, "export * from './features/orders';")).toEqual([]);
    expect(await lint(workspace, entry, "export * from './features/orders/index';")).toEqual([]);
    expect(await lint(workspace, entry, "export * from './features/orders/logic';")).toEqual([
      'deepImport',
    ]);
  });

  it('rejects every way one feature can reach another', async () => {
    const file = 'src/features/items/parts/sample.ts';
    const reaches = [
      "import { a } from '../../orders'; a();",
      "export { a } from '../../orders';",
      "export * from '../../orders/logic';",
      "export const a = import('../../orders');",
      "export type A = import('../../orders').A;",
      "import type { A } from '../../orders'; export type B = A;",
    ];
    for (const code of reaches) {
      expect(await lint(workspace, file, code), code).toEqual(['crossFeature']);
    }
  });

  it('rejects shared code that depends on a feature', async () => {
    expect(await lint(workspace, shared, "export * from '../features/items';")).toEqual([
      'sharedToFeature',
    ]);
  });

  it('allows a feature to use its own files, shared code, and packages', async () => {
    const file = 'src/features/items/parts/sample.ts';
    const allowed = ["'../logic'", "'..'", "'../../../shared/logger'", "'some-package'"];
    for (const source of allowed) {
      expect(await lint(workspace, file, `export * from ${source};`), source).toEqual([]);
    }
  });
});
