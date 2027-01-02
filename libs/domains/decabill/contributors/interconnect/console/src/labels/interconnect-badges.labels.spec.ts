import * as badges from './interconnect-badges.labels';

describe('badges', () => {
  it('name every state with a tone and an icon', () => {
    const all = [
      ...(['waiting', 'joining', 'active', 'failed', 'leaving', 'unreachable'] as const).map(badges.memberStatusBadge),
      ...(['in_sync', 'pending', 'failed'] as const).map(badges.syncStatusBadge),
      ...(['pending', 'up', 'down', 'unknown'] as const).map(badges.linkStatusBadge),
      ...(['pending', 'active', 'revoked', 'expired'] as const).map(badges.peeringStatusBadge),
      ...(['pending', 'applied', 'failed', 'rolled_back'] as const).map(badges.changeStatusBadge),
      ...(['ready', 'pending', 'failed'] as const).map(badges.readinessBadge),
      badges.unencryptedBadge(),
    ];

    for (const badge of all) {
      expect(badge).toEqual({ label: expect.any(String), tone: expect.any(String), icon: expect.any(String) });
      expect(badge.label).not.toBe('');
    }
  });

  it('warn about what is broken', () => {
    expect(badges.linkStatusBadge('down').tone).toBe('danger');
    expect(badges.memberStatusBadge('failed').tone).toBe('danger');
    expect(badges.linkStatusBadge('up').tone).toBe('success');
  });
});
