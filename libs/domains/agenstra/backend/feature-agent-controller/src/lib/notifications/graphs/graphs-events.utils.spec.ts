import { toGraphBuildFailedEvent } from './graphs-events.utils';

describe('toGraphBuildFailedEvent', () => {
  it('has no text of the error', () => {
    const failure = { clientId: 'client-1', scope: 'workspace', failedAt: '2026-12-01T10:00:00.000Z' };

    expect(toGraphBuildFailedEvent({ ...failure, error: 'never' } as never)).toEqual({
      clientId: 'client-1',
      data: failure,
    });
  });
});
