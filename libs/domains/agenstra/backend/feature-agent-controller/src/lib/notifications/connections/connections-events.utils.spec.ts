import { toConnectionEvent } from './connections-events.utils';

describe('toConnectionEvent', () => {
  it('belongs to no workspace and has no credentials, addresses and names', () => {
    const event = toConnectionEvent({
      id: 'connection-1',
      kind: 'deployment',
      provider: 'github',
      label: 'never',
      baseUrl: 'https://never.example',
      token: 'never',
      lastTestStatus: 'failed',
      lastTestedAt: new Date('2026-12-01T10:00:00.000Z'),
    } as never);

    expect(event).toEqual({
      data: {
        id: 'connection-1',
        kind: 'deployment',
        provider: 'github',
        lastTestStatus: 'failed',
        lastTestedAt: '2026-12-01T10:00:00.000Z',
      },
    });
  });
});
