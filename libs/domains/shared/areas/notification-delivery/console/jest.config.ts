export default {
  displayName: 'shared-area-notification-delivery-console',
  preset: '../../../../../../jest.preset.cjs',
  coverageDirectory: '../../../../../../coverage/libs/domains/shared/areas/notification-delivery/console',
  setupFilesAfterEnv: ['<rootDir>/test-setup.ts'],
  transform: {
    '^.+\\.(ts|mjs|js|html)$': [
      'jest-preset-angular',
      { tsconfig: '<rootDir>/tsconfig.spec.json', stringifyContentPathRegex: '\\.(html|svg)$' },
    ],
  },
  transformIgnorePatterns: ['node_modules/(?!.*\\.mjs$)'],
};
