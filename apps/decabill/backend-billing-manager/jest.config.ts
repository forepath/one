export default {
  displayName: 'decabill-backend-billing-manager',
  preset: '../../../jest.preset.cjs',
  testEnvironment: 'node',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  transform: {
    // Types are checked once by the target `typecheck`, which every test run requires.
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json', isolatedModules: true }],
  },
  // The tests run with the add-ons of our images, as the build does.
  moduleNameMapper: {
    '^\\./included-addons$': '<rootDir>/../../../libs/domains/decabill/backend/list-included-addons/src/index.ts',
  },
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../../coverage/apps/decabill/backend-billing-manager',
};
