import { BackupRunnerJob } from './backup-runner.job';

it('BackupRunnerJob does what is due', async () => {
  const runner = { runOnce: jest.fn().mockResolvedValue(undefined) };

  await new BackupRunnerJob(runner as never).run();

  expect(runner.runOnce).toHaveBeenCalledWith();
});
