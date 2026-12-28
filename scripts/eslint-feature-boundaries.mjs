import { dirname, relative, resolve, sep } from 'node:path';

const FEATURE_PATH_REGEX = /^features\/([^/]+)(?:\/(.+))?$/;
const PUBLIC_ENTRY_REGEX = /^index(?:\.[jt]sx?)?$/;

function parseFeaturePath(pathFromSrc) {
  const match = FEATURE_PATH_REGEX.exec(pathFromSrc);
  return match ? { name: match[1], inner: match[2] } : null;
}

/**
 * Keeps Feature Modules independent (ARCH-5, ADR-0010). A file inside
 * `src/features/<name>/` may use its own feature and shared code. Only files directly in
 * `src/` compose features, and only through the feature's `index.ts`.
 */
const featureBoundaries = {
  meta: {
    type: 'problem',
    docs: { description: 'Enforce Feature Module import rules (ARCH-5, ADR-0010)' },
    schema: [],
    messages: {
      crossFeature:
        'Feature "{{from}}" must not import feature "{{to}}". Combine them in a file directly in src/, or move code both need into shared code (ARCH-5).',
      sharedToFeature:
        'Shared code must not import feature "{{to}}". Only files directly in src/ may use features (ARCH-5).',
      deepImport:
        'Import feature "{{to}}" through its index.ts, not from a file inside it (ARCH-5).',
    },
  },
  create(context) {
    const srcDir = resolve(context.cwd, 'src');
    const toSrcPath = (path) => relative(srcDir, path).split(sep).join('/');
    const filePath = toSrcPath(context.filename);
    const from = parseFeaturePath(filePath);
    const isComposer = !filePath.includes('/');

    function check(source) {
      if (typeof source?.value !== 'string' || !source.value.startsWith('.')) {
        return;
      }
      const target = toSrcPath(resolve(dirname(context.filename), source.value));
      const to = parseFeaturePath(target);
      if (!to || to.name === from?.name) {
        return;
      }

      const data = { from: from?.name ?? '', to: to.name };
      if (from) {
        context.report({ node: source, messageId: 'crossFeature', data });
      } else if (!isComposer) {
        context.report({ node: source, messageId: 'sharedToFeature', data });
      } else if (to.inner && !PUBLIC_ENTRY_REGEX.test(to.inner)) {
        context.report({ node: source, messageId: 'deepImport', data });
      }
    }

    return {
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
      TSImportType: (node) => check(node.source),
    };
  },
};

/** Flat-config entry for a workspace whose ESLint runs from the workspace root. */
export const featureBoundariesConfig = {
  files: ['src/**/*.{ts,tsx}'],
  plugins: { architecture: { rules: { 'feature-boundaries': featureBoundaries } } },
  rules: { 'architecture/feature-boundaries': 'error' },
};
