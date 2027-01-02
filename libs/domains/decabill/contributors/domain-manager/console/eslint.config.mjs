import nx from '@nx/eslint-plugin';

import baseConfig from '../../../../../../eslint.config.mjs';
import overridesConfig, {
  angular as angularOverridesConfig,
} from '../../../../../../eslint.overrides.mjs';
import {
  consolePatterns,
  packagePatterns,
} from '../../../../../../eslint.patterns.mjs';

export default [
  ...baseConfig,
  ...overridesConfig,
  ...nx.configs['flat/angular'],
  ...nx.configs['flat/angular-template'],
  ...angularOverridesConfig,
  ...consolePatterns,
  ...packagePatterns,
];
