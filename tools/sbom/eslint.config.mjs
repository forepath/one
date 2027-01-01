import baseConfig from '../../eslint.config.mjs';
import overridesConfig from '../../eslint.overrides.mjs';

// `dist` is the built executor
export default [...baseConfig, ...overridesConfig, { ignores: ['**/dist'] }];
