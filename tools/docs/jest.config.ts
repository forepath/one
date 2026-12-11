export default {
  displayName: 'docs-generator',
  preset: '../../jest.preset.cjs',
  testEnvironment: 'node',
  coverageDirectory: '../../coverage/tools/docs',
  testMatch: ['**/src/**/*.spec.ts'],
};
