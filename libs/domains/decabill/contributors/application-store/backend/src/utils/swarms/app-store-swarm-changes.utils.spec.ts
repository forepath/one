import { queryMock, tableMock } from '../../testing/table-mock.testing';

import { expectGeneration, operationRow, replaceWaiting } from './app-store-swarm-changes.utils';

describe('changes of applications in swarms', () => {
  it('queue an operation without a server', () => {
    const operation = { kind: 'update' as const, params: {}, progress: {}, actorUserId: 'u', asAdmin: false };

    expect(operationRow('swarm', 'app', operation)).toEqual({
      ...operation,
      swarmId: 'swarm',
      installationId: 'app',
      subscriptionItemId: null,
      status: 'queued',
      tenantId: 'default',
    });
  });

  it('notice another entry server', async () => {
    const none = tableMock() as never;
    const some = tableMock({ findOne: jest.fn(async () => ({ generation: 2 })) }) as never;

    await expect(expectGeneration(none, 'swarm', null)).resolves.toBeUndefined();
    await expect(expectGeneration(some, 'swarm', 2)).resolves.toBeUndefined();
    await expect(expectGeneration(some, 'swarm', null)).rejects.toMatchObject({ reason: 'entry_changed' });
  });

  it('replace only an operation that waits', async () => {
    const query = queryMock();
    const manager = tableMock({ createQueryBuilder: jest.fn(() => query) }) as never;

    await replaceWaiting(manager, 'op');
    expect(query.set.mock.calls[0][0]).toMatchObject({ status: 'failed', errorCode: 'replaced', planned: null });

    query.execute.mockResolvedValue({ affected: 0 });
    await expect(replaceWaiting(manager, 'op')).rejects.toMatchObject({ reason: 'busy' });
  });
});
