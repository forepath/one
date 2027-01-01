import type { Config } from 'jest';
import { getJestProjectsAsync } from '@nx/jest';

export default async (): Promise<Config> => ({
  projects: await getJestProjectsAsync(),
  // Worker limits of a run over all projects come from this file, not from jest.preset.cjs.
  maxWorkers: 2,
  workerIdleMemoryLimit: '1GB',
});
