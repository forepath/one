import baseConfig from '../../eslint.config.mjs';
import overridesConfig from '../../eslint.overrides.mjs';

export default [
  ...baseConfig,
  ...overridesConfig,
  {
    // The layout is plain JavaScript without a package name, because the structure check runs without a build.
    files: ['rules/utils/layout.ts'],
    rules: { '@nx/enforce-module-boundaries': 'off' },
  },
];
