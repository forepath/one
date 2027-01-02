export default {
  displayName: 'agenstra-contributor-github-backend',
  preset: '../../../../../../jest.preset.cjs',
  coverageDirectory: '../../../../../../coverage/libs/domains/agenstra/contributors/github/backend',
  testEnvironment: 'node',
  transform: { '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }] },
  moduleFileExtensions: ['ts', 'js', 'json'],
};
