import baseConfig from '../../eslint.config.mjs';
import overridesConfig from '../../eslint.overrides.mjs';

export default [
  ...baseConfig,
  ...overridesConfig,
  {
    ignores: ['dist'],
  },
];
