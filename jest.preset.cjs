const path = require('path');
const nxPreset = require('@nx/jest/preset').default;

const reporters = ['default'];
const isCi =
  process.env.CI === 'true' ||
  process.env.NX_TASK_TARGET_CONFIGURATION === 'ci';

// Emit compact per-project JSON under test-results/ for PR comments (CI only).
if (isCi) {
  reporters.push([
    path.join(__dirname, 'tools/ci/jest-pr-summary-reporter.cjs'),
    {},
  ]);
}

module.exports = {
  ...nxPreset,
  reporters,
  // Safe defaults for every machine: Jest would otherwise start one worker per CPU core, and a few large suites can then
  // use up all memory. A worker that has grown past 1 GB is replaced between test files. CI (4 vCPU, 16 GB, several
  // projects in parallel with coverage) needs the same limits.
  // They are set here and not as arguments in nx.json: Jest keeps the first of duplicated flags, so an argument there
  // would silently win over a `--maxWorkers` passed on the command line.
  maxWorkers: 2,
  workerIdleMemoryLimit: '1GB',
  // The first test of a file also pays for loading the code. On a busy machine that alone can take the usual 5 seconds.
  testTimeout: 20_000,
};
