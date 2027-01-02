export default {
  displayName: 'agenstra-backend-agent-manager',
  preset: '../../../jest.preset.cjs',
  testEnvironment: 'node',
  transform: {
    // Types are checked once by the target `typecheck`, which every test run requires.
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json', isolatedModules: true }],
  },
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../../coverage/apps/agenstra/backend-agent-manager',
};
