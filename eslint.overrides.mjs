import importPlugin from 'eslint-plugin-import';

export default [
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    plugins: { import: importPlugin },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          // typescript-eslint v8 changed the default to 'all'; keep the pre-upgrade behaviour.
          caughtErrors: 'none',
        },
      ],
      '@typescript-eslint/no-explicit-any': 'off',
      // Heavy browser libraries load on demand; a runtime import would put them on every route that reaches the file.
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'monaco-editor',
              allowTypeImports: true,
              message:
                'Use MonacoLoaderService (@forepath/shared/frontend/util-monaco); only import types here.',
            },
            {
              name: 'apexcharts',
              allowTypeImports: true,
              message:
                'ng-apexcharts loads ApexCharts with the first chart; only import types here.',
            },
          ],
        },
      ],
      'no-fallthrough': ['error', { allowEmptyCase: true }],
      'import/order': [
        'error',
        {
          groups: [
            'builtin',
            'external',
            'internal',
            'parent',
            'sibling',
            'index',
          ],
          'newlines-between': 'always',
          alphabetize: {
            order: 'asc',
            caseInsensitive: true,
          },
          pathGroups: [
            {
              pattern: '@/**',
              group: 'internal',
              position: 'before',
            },
          ],
          pathGroupsExcludedImportTypes: ['builtin'],
        },
      ],
      'padding-line-between-statements': [
        'error',
        { blankLine: 'always', prev: '*', next: 'block-like' },
        { blankLine: 'always', prev: 'block-like', next: '*' },
        { blankLine: 'always', prev: '*', next: 'if' },
        { blankLine: 'always', prev: 'if', next: '*' },
        { blankLine: 'always', prev: '*', next: 'for' },
        { blankLine: 'always', prev: 'for', next: '*' },
        { blankLine: 'always', prev: '*', next: 'while' },
        { blankLine: 'always', prev: 'while', next: '*' },
        { blankLine: 'always', prev: '*', next: 'return' },
        { blankLine: 'always', prev: ['const', 'let', 'var'], next: '*' },
        {
          blankLine: 'never',
          prev: ['const', 'let', 'var'],
          next: ['const', 'let', 'var'],
        },
      ],
      'padded-blocks': ['error', 'never'],
    },
  },
];

/** Angular projects only: these rules need the @angular-eslint plugins registered by the nx flat/angular configs. */
export const angular = [
  {
    files: ['**/*.ts'],
    rules: {
      // Newly enabled by the angular-eslint v22 recommended set; the Angular v22 migration sets ChangeDetectionStrategy.Eager on purpose.
      '@angular-eslint/prefer-on-push-component-change-detection': 'off',
      // Workspace rules (tools/eslint-rules): <name>/<name>.component.{ts,html,scss}, no inline templates/styles,
      // no empty or unreferenced component files. Specs and stories are exempt inside the rules.
      '@nx/workspace-angular-component-files': 'error',
      '@nx/workspace-angular-component-folder': 'error',
    },
  },
  {
    files: ['**/*.html'],
    rules: {
      // Newly enabled by the angular-eslint v22 template recommended set; were not enforced before the upgrade.
      '@angular-eslint/template/interactive-supports-focus': 'off',
      '@angular-eslint/template/click-events-have-key-events': 'off',
    },
  },
];
