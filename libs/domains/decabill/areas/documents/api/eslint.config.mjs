import baseConfig from '../../../../../../eslint.config.mjs';
import overridesConfig from '../../../../../../eslint.overrides.mjs';
import {
  apiPatterns,
  packagePatterns,
} from '../../../../../../eslint.patterns.mjs';

export default [
  ...baseConfig,
  ...overridesConfig,
  ...apiPatterns,
  ...packagePatterns,
];
