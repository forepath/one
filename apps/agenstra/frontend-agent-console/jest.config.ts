export default {
  displayName: 'agenstra-frontend-agent-console',
  preset: '../../../jest.preset.cjs',
  setupFilesAfterEnv: ['<rootDir>/src/test-setup.ts'],
  coverageDirectory: '../../../coverage/apps/agenstra/frontend-agent-console',
  transform: {
    '^.+\\.(ts|mjs|js|html)$': [
      'jest-preset-angular',
      {
        tsconfig: '<rootDir>/tsconfig.spec.json',
        stringifyContentPathRegex: '\\.(html|svg)$',
      },
    ],
  },
  transformIgnorePatterns: ['node_modules/(?!.*\\.mjs$)'],
  // See the feature library: CommonJS tests cannot parse the factory of the graph worker.
  moduleNameMapper: {
    '^(\\.{1,2}/)+graph-worker\\.factory$':
      '<rootDir>/../../../libs/domains/agenstra/frontend/feature-agent-console/jest/graph-worker.factory.ts',
  },
  snapshotSerializers: [
    'jest-preset-angular/build/serializers/no-ng-attributes',
    'jest-preset-angular/build/serializers/ng-snapshot',
    'jest-preset-angular/build/serializers/html-comment',
  ],
};
