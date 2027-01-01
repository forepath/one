export default {
  displayName: 'decabill-backend-feature-billing-manager',
  preset: '../../../../../jest.preset.cjs',
  testEnvironment: 'node',
  transform: {
    // Types are checked once by the target `typecheck`, which every test run requires. Checking them again for each
    // test file needs more than 1 GB per worker and takes many times longer.
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json', isolatedModules: true }],
  },
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../../../../coverage/libs/domains/decabill/backend/feature-billing-manager',
};
