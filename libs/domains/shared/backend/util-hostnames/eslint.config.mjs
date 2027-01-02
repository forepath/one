import baseConfig from '../../../../../eslint.config.mjs';
import overridesConfig from '../../../../../eslint.overrides.mjs';

export default [
  ...baseConfig,
  ...overridesConfig,
  {
    files: ['**/*.json'],
    rules: {
      '@nx/dependency-checks': [
        'error',
        {
          ignoredFiles: ['{projectRoot}/eslint.config.{js,cjs,mjs,ts,cts,mts}'],
        },
      ],
    },
    languageOptions: {
      parser: await import('jsonc-eslint-parser'),
    },
  },
];
