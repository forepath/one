import baseConfig from '../../../../../../eslint.config.mjs';
import overridesConfig from '../../../../../../eslint.overrides.mjs';
import {
  backendPatterns,
  packagePatterns,
} from '../../../../../../eslint.patterns.mjs';

export default [
  ...baseConfig,
  ...overridesConfig,
  ...backendPatterns,
  ...packagePatterns,
];
