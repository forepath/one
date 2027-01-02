import type { Logger } from '@nestjs/common';

import { BACKUP_SETTINGS } from '../constants/backup-manager.settings';

import { errorMessage } from './backup-errors.utils';

/** Works on a few servers at the same time. One that fails does not stop the others. */
export async function eachInParallel<T>(
  items: readonly T[],
  worker: (item: T) => Promise<void>,
  logger: Pick<Logger, 'warn'>,
): Promise<void> {
  let next = 0;

  await Promise.all(
    Array.from({ length: Math.min(BACKUP_SETTINGS.values.concurrency, items.length) }, async () => {
      while (next < items.length) {
        const item = items[next++];

        await worker(item).catch((error: unknown) => logger.warn(`Backup task failed: ${errorMessage(error)}`));
      }
    }),
  );
}
