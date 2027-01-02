export default {
  displayName: 'shared-contributor-digital-ocean-backend',
  preset: '../../../../../../jest.preset.cjs',
  coverageDirectory: '../../../../../../coverage/libs/domains/shared/contributors/digital-ocean/backend',
  testEnvironment: 'node',
  transform: { '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }] },
  moduleFileExtensions: ['ts', 'js', 'json'],
};
