export default {
  displayName: 'agenstra-contributor-opencode-manager',
  preset: '../../../../../../jest.preset.cjs',
  coverageDirectory: '../../../../../../coverage/libs/domains/agenstra/contributors/opencode/manager',
  testEnvironment: 'node',
  transform: { '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }] },
  moduleFileExtensions: ['ts', 'js', 'json'],
};
