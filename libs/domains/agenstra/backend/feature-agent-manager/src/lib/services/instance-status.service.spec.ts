import type { DataSource } from 'typeorm';

import { InstanceStatusService } from './instance-status.service';
import { WaitingLinesService } from './waiting-lines.service';

describe('InstanceStatusService', () => {
  const lines = [{ name: 'chats', waiting: 2, oldestWaitingSince: '2027-01-01T00:00:00.000Z' }];
  const waitingLines = Object.assign(new WaitingLinesService(), { overview: () => lines });

  it('reports its database and what waits in its memory', async () => {
    const query = jest.fn(async () => []);
    const service = new InstanceStatusService({ query } as unknown as DataSource, waitingLines);

    await expect(service.getStatus()).resolves.toMatchObject({
      serviceName: 'agent-manager',
      waitingLines: lines,
      dependencies: { database: 'healthy', redis: 'not_applicable' },
    });

    query.mockRejectedValue(new Error('gone'));
    await expect(service.getStatus()).resolves.toMatchObject({ dependencies: { database: 'degraded' } });
  });
});
