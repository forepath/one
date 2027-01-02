import { pickNoticeParams, toEventMessage } from './notices.utils';

describe('messages from events', () => {
  it('keeps primitives only', () => {
    expect(
      pickNoticeParams({ a: 1, b: 'x', c: true, d: null, e: { nested: 1 }, f: Number.NaN, g: [1] }, [
        'a',
        'b',
        'c',
        'd',
        'e',
        'f',
        'g',
        'missing',
      ]),
    ).toEqual({ a: 1, b: 'x', c: true, d: null });
  });

  it('asks the rule for the severity and the key of the problem', () => {
    const rule = {
      audience: 'staff',
      severity: ({ status }: Record<string, unknown>) => (status === 'failed' ? ('danger' as const) : null),
      params: [['serverId', 'id']] as const,
      resolveKey: ({ id }: Record<string, unknown>) => `server:${id}`,
    };

    expect(toEventMessage('server.checked', { id: 'i', status: 'failed' }, rule)).toEqual({
      type: 'server.checked',
      audience: 'staff',
      severity: 'danger',
      params: { serverId: 'i' },
      resolveKey: 'server:i',
    });
    expect(toEventMessage('server.checked', { id: 'i' }, rule)).toBeNull();
    expect(toEventMessage('server.checked', {}, undefined)).toBeNull();
  });
});
