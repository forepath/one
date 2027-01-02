import { BACKUP_SETTINGS } from '../constants/backup-manager.settings';

import { eachInParallel } from './backup-parallel.utils';

describe('eachInParallel', () => {
  it('works on as many servers as the setting allows, and goes on after an error', async () => {
    const logger = { warn: jest.fn() };
    const done: number[] = [];
    let running = 0;
    let most = 0;

    await eachInParallel(
      Array.from({ length: 20 }, (_, index) => index),
      async (index) => {
        most = Math.max(most, ++running);
        await new Promise((resolve) => setImmediate(resolve));
        running--;

        if (index === 3) throw new Error('no route');

        done.push(index);
      },
      logger,
    );

    expect(most).toBe(BACKUP_SETTINGS.values.concurrency);
    expect(done).toHaveLength(19);
    expect(logger.warn).toHaveBeenCalledWith('Backup task failed: no route');
  });
});
