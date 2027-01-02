export default {
  displayName: 'decabill-area-notifications-backend',
  preset: '../../../../../../jest.preset.cjs',
  coverageDirectory: '../../../../../../coverage/libs/domains/decabill/areas/notifications/backend',
  testEnvironment: 'node',
  transform: { '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }] },
  moduleFileExtensions: ['ts', 'js', 'json'],
};
