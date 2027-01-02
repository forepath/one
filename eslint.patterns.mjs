import { createRequire } from 'node:module';

import importPlugin from 'eslint-plugin-import';
import jsoncEslintParser from 'jsonc-eslint-parser';

const { layout } = createRequire(import.meta.url)(
  './tools/structure/lib/layout.cjs',
);
const { limits } = layout;

const NO_ENVIRONMENT = {
  object: 'process',
  property: 'env',
  message:
    'Only the shared settings reader knows environment variables. Define the value in constants/<key>.settings.ts with defineSettings.',
};
const NO_ENUM = {
  selector: 'TSEnumDeclaration',
  message:
    'Use a list and a type: export const X = [...] as const; export type X = (typeof X)[number];',
};
const maxLines = (severity, max) => [
  severity,
  { max, skipBlankLines: false, skipComments: false },
];

/**
 * The patterns of migrated code: areas, contributors and shared libraries that follow the new structure. Old libraries
 * do not use them, their violations are only counted (see tools/structure/README.md).
 */
const common = [
  {
    files: ['src/**/*.ts'],
    plugins: { import: importPlugin },
    rules: {
      '@nx/workspace-structure-content': 'error',
      '@nx/workspace-structure-dependencies': 'error',
      '@nx/workspace-structure-method-names': 'error',
      '@nx/workspace-structure-place': 'error',
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        { allowExpressions: true, allowTypedFunctionExpressions: true },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/naming-convention': [
        'error',
        { selector: 'typeLike', format: ['PascalCase'] },
        {
          selector: 'method',
          format: ['camelCase'],
          leadingUnderscore: 'forbid',
        },
        { selector: 'function', format: ['camelCase', 'PascalCase'] },
        {
          selector: 'variable',
          modifiers: ['const', 'global'],
          format: ['UPPER_CASE', 'camelCase', 'PascalCase'],
        },
      ],
      'import/no-default-export': 'error',
      'max-classes-per-file': ['error', 1],
      'max-lines': maxLines('error', limits.fileLines),
      'no-restricted-properties': ['error', NO_ENVIRONMENT],
      'no-restricted-syntax': ['error', NO_ENUM],
    },
  },
  {
    // The registration is what the application loads.
    files: [
      'src/index.ts',
      'src/*.area.ts',
      'src/*.area-ui.ts',
      'src/*.contributor.ts',
      'src/*.contributor-ui.ts',
    ],
    rules: { 'import/no-default-export': 'off' },
  },
  {
    // Small parts that only one request or test uses may be in the same file.
    files: ['src/dto/**/*.ts', 'src/testing/**/*.ts'],
    rules: { 'max-classes-per-file': 'off' },
  },
  {
    files: ['src/**/*.spec.ts'],
    rules: {
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      'max-classes-per-file': 'off',
      'max-lines': 'off',
      'no-restricted-properties': 'off',
    },
  },
];

/** Constructor first, then what others may call, then the helpers. */
const memberOrder = (fields) => ({
  '@typescript-eslint/member-ordering': [
    'error',
    {
      default: [
        ...fields,
        'constructor',
        'public-method',
        'protected-method',
        'private-method',
      ],
    },
  ],
});

export const backendPatterns = [
  ...common,
  { files: ['src/**/*.ts'], rules: memberOrder(['field']) },
];

export const apiPatterns = common;

/** Needs the configurations `flat/angular` and `flat/angular-template` of Nx before it. */
export const consolePatterns = [
  ...common,
  {
    files: ['src/**/*.ts'],
    rules: {
      ...memberOrder(['field']),
      '@angular-eslint/prefer-inject': 'error',
      '@angular-eslint/prefer-output-emitter-ref': 'error',
      '@angular-eslint/prefer-signals': 'error',
    },
  },
  {
    files: ['src/**/*.component.ts'],
    rules: { 'max-lines': maxLines('warn', limits.componentLines.warning) },
  },
  {
    files: ['src/**/*.component.html'],
    rules: { 'max-lines': maxLines('warn', limits.templateLines.warning) },
  },
];

/** `package.json` lists exactly what the code of the library needs, in the version of the main `package.json`. */
export const packagePatterns = [
  {
    files: ['**/package.json'],
    languageOptions: { parser: jsoncEslintParser },
    rules: {
      '@nx/dependency-checks': [
        'error',
        {
          // Without one of these targets the rule checks nothing. Every library has `lint`, but not every one is built.
          buildTargets: ['build', 'lint'],
          ignoredFiles: [
            '{projectRoot}/*.config.{js,cjs,mjs,ts,cts,mts}',
            '{projectRoot}/test-setup.ts',
            '{projectRoot}/src/**/*.{spec,stories,testing}.ts',
          ],
          ignoredDependencies: Object.keys(layout.packagesLoadedWhileRunning),
        },
      ],
    },
  },
];
