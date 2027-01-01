import type { WaitingLine } from '@forepath/shared/backend';
import type { KeyedFifoQueue } from '@forepath/shared/backend/util-keyed-queue';
import { Injectable } from '@nestjs/common';

/** The lines in memory in which work waits. The manager has no queues outside its process, so it reports these. */
@Injectable()
export class WaitingLinesService {
  private readonly lines = new Map<string, Pick<KeyedFifoQueue, 'overview'>>();

  register(name: string, line: Pick<KeyedFifoQueue, 'overview'>): void {
    this.lines.set(name, line);
  }

  overview(): WaitingLine[] {
    return [...this.lines].map(([name, line]) => ({ name, ...line.overview() }));
  }
}
