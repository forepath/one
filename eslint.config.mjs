import { readFileSync } from 'node:fs';
import globals from 'globals';
import nx from '@nx/eslint-plugin';
import noUnsanitizedPlugin from 'eslint-plugin-no-unsanitized';
import securityPlugin from 'eslint-plugin-security';
import jsoncEslintParser from 'jsonc-eslint-parser';

// Kept in JSON so the tools/code generators can extend it with updateJson.
const depConstraints = JSON.parse(
  readFileSync(
    new URL('./eslint.dep-constraints.json', import.meta.url),
    'utf8',
  ),
);

export default [
  ...nx.configs['flat/base'],
  {
    files: ['**/*.json'],
    // Override or add rules here
    rules: {},
    languageOptions: {
      parser: jsoncEslintParser,
    },
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: true,
          allow: [],
          depConstraints,
        },
      ],
    },
  },
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    rules: {
      // Newly enabled by the typescript-eslint v8 recommended set; were not enforced before the upgrade.
      '@typescript-eslint/no-empty-function': 'off',
      '@typescript-eslint/no-empty-object-type': 'off',
      '@typescript-eslint/no-unused-expressions': 'off',
    },
  },
  {
    // Security lint (backend + frontend). Rules the codebase is clean for are errors; heuristic rules with known
    // hits (dynamic RegExp, child_process, plugin require, timing-safe comparisons) warn so findings stay visible
    // without blocking. detect-object-injection and detect-non-literal-fs-filename are off: they flag nearly every
    // bracket access / fs call and drown real findings (path traversal is handled by resolvePathWithin()).
    files: [
      '**/*.ts',
      '**/*.tsx',
      '**/*.js',
      '**/*.jsx',
      '**/*.mjs',
      '**/*.cjs',
    ],
    plugins: {
      security: securityPlugin,
      'no-unsanitized': noUnsanitizedPlugin,
    },
    rules: {
      'security/detect-bidi-characters': 'error',
      'security/detect-buffer-noassert': 'error',
      'security/detect-disable-mustache-escape': 'error',
      'security/detect-eval-with-expression': 'error',
      'security/detect-new-buffer': 'error',
      'security/detect-no-csrf-before-method-override': 'error',
      'security/detect-pseudoRandomBytes': 'error',
      'security/detect-child-process': 'warn',
      'security/detect-non-literal-regexp': 'warn',
      'security/detect-non-literal-require': 'warn',
      'security/detect-possible-timing-attacks': 'warn',
      'security/detect-unsafe-regex': 'warn',
      'security/detect-object-injection': 'off',
      'security/detect-non-literal-fs-filename': 'off',
      'no-unsanitized/method': 'error',
      'no-unsanitized/property': 'error',
    },
  },
  {
    // Known innerHTML sinks in shared/frontend/feature-docs (Mermaid SVG / highlighted code) pending a sanitizer
    // review; keep visible, do not block. Globs are relative to the linting project, hence the component folders.
    files: [
      '**/components/mermaid-diagram/*.ts',
      '**/components/docs-content/*.ts',
    ],
    rules: {
      'no-unsanitized/method': 'warn',
      'no-unsanitized/property': 'warn',
    },
  },
  {
    files: ['**/*.spec.ts', '**/*.spec.tsx', '**/*.spec.js', '**/*.spec.jsx'],
    languageOptions: {
      globals: globals.jest,
    },
    rules: {
      // Test code builds dynamic regexes, spawns helpers and compares fake secrets on purpose.
      'security/detect-child-process': 'off',
      'security/detect-non-literal-regexp': 'off',
      'security/detect-non-literal-require': 'off',
      'security/detect-possible-timing-attacks': 'off',
      'security/detect-unsafe-regex': 'off',
    },
  },
];
