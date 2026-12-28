import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import { featureBoundariesConfig } from '../scripts/eslint-feature-boundaries.mjs';

export default tseslint.config(
  { ignores: ['dist/**', 'dist-e2e/**', '.impeccable/**', '**/.impeccable/**'] },
  // Explicit because one process (an editor, the tooling tests) may load both workspaces' configs
  { languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['vite.config.ts', 'dev/**/*.ts'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.node,
    },
  },
  featureBoundariesConfig,
);
