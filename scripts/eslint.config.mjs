import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['.impeccable/**', '**/.impeccable/**'] },
  {
    ...js.configs.recommended,
    files: ['**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: globals.node,
    },
  },
];
