import { ConflictException, ForbiddenException } from '@nestjs/common';

import {
  interconnectRow,
  item,
  ITEM_ID,
  link,
  member,
  mockOf,
  network,
  SUB_ID,
  summary,
  USER_ID,
} from '../testing/interconnect-rows.testing';

import { InterconnectServiceOverviewService } from './interconnect-service-overview.service';

describe('InterconnectServiceOverviewService', () => {
  let access: Record<string, jest.Mock>;
  let summaries: Record<string, jest.Mock>;
  let reconciler: Record<string, jest.Mock>;
  let collect: Record<string, jest.Mock>;
  let audit: Record<string, jest.Mock>;
  let service: InterconnectServiceOverviewService;
  const customer = { userId: USER_ID, actorUserId: USER_ID };

  beforeEach(() => {
    access = mockOf(['serviceTarget', 'assertWritable'], {
      serviceTarget: { subscription: { id: SUB_ID, userId: USER_ID }, item: item(), moduleRow: interconnectRow() },
    });
    summaries = mockOf(['findByItemId', 'upsert'], { findByItemId: summary({ wireguardAvailable: false }) });
    reconciler = { ensureTooling: jest.fn(), trigger: jest.fn() };
    collect = mockOf(['collectItem']);
    audit = mockOf(['record']);
    service = new InterconnectServiceOverviewService(
      access as never,
      mockOf(['listByIds'], { listByIds: [network()] }) as never,
      mockOf(['listByItemId'], { listByItemId: [member('m1')] }) as never,
      mockOf(['listByMemberIds'], { listByMemberIds: [link('l1', 'm1', 'm2', { transport: 'gre' })] }) as never,
      summaries as never,
      mockOf(['peekReadiness'], { peekReadiness: 'ready' }) as never,
      { isToolingBusy: jest.fn().mockReturnValue(false) } as never,
      reconciler as never,
      reconciler as never,
      collect as never,
      audit as never,
    );
  });

  it('shows tooling, readiness, memberships and links (unencrypted flag, warnings)', async () => {
    const overview = await service.getOverview(SUB_ID, ITEM_ID, customer);

    expect(access.serviceTarget).toHaveBeenCalledWith(SUB_ID, ITEM_ID, customer);
    expect(overview).toMatchObject({
      toolingInstalled: true,
      networkManagerReadiness: 'ready',
      readOnly: false,
      wireguardAvailable: false,
    });
    expect(overview.memberships[0].network).toMatchObject({ name: 'office' });
    expect(overview.links[0]).toMatchObject({ id: 'l1', unencrypted: true });
    expect(overview.warnings[0]).toEqual({
      code: 'INTERCONNECT_WIREGUARD_UNAVAILABLE',
      message: expect.stringContaining('WireGuard is not available'),
    });
  });

  it('shows the host warnings of the last reconcile and hides the other end of peering links', async () => {
    const rejected = {
      code: 'INTERCONNECT_PEERING_PREFIX_REJECTED' as const,
      params: { peeringId: 'p1', cidr: '10.0.0.0/24', conflict: '10.0.0.3' },
      message: 'x',
    };

    summaries.findByItemId.mockResolvedValue(
      summary({
        wireguardAvailable: false,
        hostWarnings: [rejected, { code: 'INTERCONNECT_WIREGUARD_UNAVAILABLE', message: 'dup' }],
      }),
    );
    service = new InterconnectServiceOverviewService(
      access as never,
      mockOf(['listByIds'], { listByIds: [network()] }) as never,
      mockOf(['listByItemId'], { listByItemId: [member('m1')] }) as never,
      mockOf(['listByMemberIds'], {
        listByMemberIds: [link('l1', 'm1', 'peer', { peeringId: 'p1', networkId: 'other-network' })],
      }) as never,
      summaries as never,
      mockOf(['peekReadiness'], { peekReadiness: 'pending' }) as never,
      { isToolingBusy: jest.fn().mockReturnValue(false) } as never,
      reconciler as never,
      reconciler as never,
      collect as never,
      audit as never,
    );

    const overview = await service.getOverview(SUB_ID, ITEM_ID, customer);

    expect(overview.warnings.map((warning) => warning.code)).toEqual([
      'INTERCONNECT_WIREGUARD_UNAVAILABLE',
      'INTERCONNECT_PEERING_PREFIX_REJECTED',
    ]);
    expect(overview.links[0]).toMatchObject({ memberAId: 'm1', memberBId: null, endpointB: null, readOnly: true });
    expect(JSON.stringify(overview.links)).not.toContain('other-network');
  });

  it('refreshes live (409 when unreachable) and retries: tooling install or forced re-apply', async () => {
    collect.collectItem.mockRejectedValueOnce(new Error('down'));
    await expect(service.refresh(SUB_ID, ITEM_ID, customer)).rejects.toBeInstanceOf(ConflictException);

    await service.retry(SUB_ID, ITEM_ID, customer);
    expect(summaries.upsert).toHaveBeenCalledWith(ITEM_ID, SUB_ID, { appliedHash: null, error: null });
    expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID], 0);

    summaries.findByItemId.mockResolvedValueOnce(summary({ toolingInstalled: false }));
    await service.retry(SUB_ID, ITEM_ID, customer);
    expect(reconciler.ensureTooling).toHaveBeenCalled();

    access.assertWritable.mockRejectedValueOnce(new ForbiddenException());
    await expect(service.retry(SUB_ID, ITEM_ID, customer)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
