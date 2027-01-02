import { InAppNoticesService } from './in-app-notices.service';
import { NoticeAudienceService } from './notice-audience.service';

const RULES = {
  'payment.failed': {
    audience: 'customer',
    severity: 'danger',
    params: [['invoiceId', 'id']],
    resolveKey: ({ id }: Record<string, unknown>) => `payment.failed:${id}`,
  },
  'node_agent.online': {
    audience: 'staff',
    severity: 'success',
    params: ['hostname'],
    resolves: ({ nodeAgentId }: Record<string, unknown>) => `node_agent.offline:${nodeAgentId}`,
  },
  'document.party.invited': { audience: 'signer', severity: 'info', params: ['documentId'] },
} as const;

describe('InAppNoticesService', () => {
  const directory = { findProfile: jest.fn() };
  const registrations = { event: jest.fn() };
  const service = new InAppNoticesService(new NoticeAudienceService(directory as never), RULES, registrations as never);
  const find = (type: string, data: Record<string, unknown>, clientId?: string) =>
    service.find({ type, scopeKey: 'tenant-a', clientId, data });

  beforeEach(() => {
    jest.resetAllMocks();
    directory.findProfile.mockResolvedValue({ id: 'profile-1' });
  });

  it('sends events of customers to their profile and to interested staff, with a limit', async () => {
    await expect(find('payment.failed', { id: 'inv' }, 'u-1')).resolves.toEqual({
      resolves: undefined,
      message: {
        rooms: ['profile:profile-1', 'staff:customer-events'],
        draft: {
          type: 'payment.failed',
          severity: 'danger',
          params: { invoiceId: 'inv' },
          source: 'platform',
          resolveKey: 'payment.failed:inv',
        },
        limit: { key: 'tenant-a:u-1:payment.failed', events: 10, windowMs: 60_000 },
      },
    });
  });

  it('uses the account as long as there is no profile, or when it cannot be read', async () => {
    directory.findProfile.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('no database'));

    for (let round = 0; round < 2; round++) {
      expect((await find('payment.failed', { id: 'inv' }, 'u-2'))?.message?.rooms).toEqual([
        'user:u-2',
        'staff:customer-events',
      ]);
    }
  });

  it('ends the problem with the event that follows it', async () => {
    await expect(find('node_agent.online', { nodeAgentId: 'n-1', hostname: 'h' })).resolves.toEqual({
      resolves: 'node_agent.offline:n-1',
      message: {
        rooms: ['staff:admins'],
        draft: { type: 'node_agent.online', severity: 'success', params: { hostname: 'h' }, source: 'platform' },
      },
    });
  });

  it('sends invitations only to signers with an account', async () => {
    expect((await find('document.party.invited', { documentId: 'd', userId: 's-1' }))?.message?.rooms).toEqual([
      'user:s-1',
    ]);
    expect((await find('document.party.invited', { documentId: 'd', userId: null }))?.message).toBeUndefined();
  });

  it('uses the rules of contributors', async () => {
    registrations.event.mockReturnValue({ notice: { audience: 'staff', severity: 'info', params: [] } });
    expect((await find('acme.done', {}))?.message?.draft.type).toBe('acme.done');
  });

  it('only checks the rooms again after a change of an account or a profile', async () => {
    await expect(find('user.updated', { id: 'u-1' })).resolves.toEqual({ refreshUserId: 'u-1' });
    await expect(find('customer_profile.created', { profileId: 'p', userId: 'u-2' })).resolves.toEqual({
      refreshUserId: 'u-2',
    });
  });

  it('says nothing about other events', async () => {
    await expect(find('invoice.created', { id: 'i' })).resolves.toBeNull();
  });
});
