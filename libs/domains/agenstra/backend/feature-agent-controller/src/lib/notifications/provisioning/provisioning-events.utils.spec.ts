import { toDeprovisionFailedEvent } from './provisioning-events.utils';

describe('toDeprovisionFailedEvent', () => {
  it('names the server that may still cost money', () => {
    const failure = {
      clientId: 'client-1',
      providerType: 'hetzner',
      serverId: '42',
      reason: 'delete_failed',
    } as const;

    expect(toDeprovisionFailedEvent({ ...failure, token: 'never' } as never)).toEqual({
      clientId: 'client-1',
      data: failure,
    });
  });
});
