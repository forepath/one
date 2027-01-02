import { toOperationDto } from './app-store-operation-dto.utils';

describe('toOperationDto', () => {
  it('answers what happened, never what an operation works with', () => {
    const at = new Date('2026-01-01T00:00:00Z');

    expect(
      toOperationDto({
        id: 'op',
        kind: 'update',
        status: 'running',
        params: { targetVersion: '1.1.0' },
        error: null,
        log: 'log',
        queuedAt: at,
        startedAt: at,
        finishedAt: null,
        planned: { values: { SECRET: 'x' } },
      } as never),
    ).toEqual({
      id: 'op',
      kind: 'update',
      status: 'running',
      params: { targetVersion: '1.1.0' },
      error: null,
      errorCode: null,
      log: 'log',
      queuedAt: at.toISOString(),
      startedAt: at.toISOString(),
      finishedAt: null,
    });
  });
});
