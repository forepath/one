import {
  ITEM_ID,
  KEY_A,
  KEY_B,
  SUB_ID,
  USER_ID,
  interconnectRow,
  item,
  link,
  member,
  mockOf,
  network,
  summary,
} from './__fixtures__/interconnect-service.fixtures';
import { InterconnectCollectService } from './interconnect-collect.service';

function detect(overrides: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);

  return {
    toolingInstalled: true,
    configured: true,
    wireguardTools: true,
    wireguardAvailable: true,
    publicKey: KEY_A,
    wireguard: [
      {
        interface: 'dic-0a1b2c3d',
        publicKey: KEY_A,
        listenPort: 51820,
        peers: [
          {
            publicKey: KEY_B,
            endpoint: null,
            allowedIps: [],
            latestHandshake: now - 10,
            rxBytes: 1000,
            txBytes: 2000,
            keepalive: 25,
          },
        ],
      },
    ],
    links: [
      {
        name: 'dic-0a1b2c3d',
        kind: 'wireguard',
        state: 'UNKNOWN',
        up: true,
        mtu: 1420,
        local: null,
        remote: null,
        vni: null,
        port: null,
        key: null,
        rxBytes: 1000,
        txBytes: 2000,
      },
    ],
    policy: { loaded: true, ruleCount: 3 },
    frr: {
      installed: false,
      active: false,
      managed: false,
      foreign: false,
      ospfNeighbors: [],
      bgpPeers: [],
      bfdPeers: [],
    },
    ...overrides,
  };
}

describe('InterconnectCollectService', () => {
  let members: Record<string, jest.Mock>;
  let links: Record<string, jest.Mock>;
  let networks: Record<string, jest.Mock>;
  let changes: Record<string, jest.Mock>;
  let summaries: Record<string, jest.Mock>;
  let subscriptions: Record<string, jest.Mock>;
  let items: Record<string, jest.Mock>;
  let addons: Record<string, jest.Mock>;
  let samples: Record<string, jest.Mock>;
  let host: Record<string, jest.Mock>;
  let reconciler: Record<string, jest.Mock>;
  let peerings: Record<string, jest.Mock>;
  let events: Record<string, jest.Mock>;
  let notify: jest.Mock & { resolve?: jest.Mock };
  let sink: { forModule: jest.Mock; signalStateChange: jest.Mock };
  let service: InterconnectCollectService;

  beforeEach(() => {
    members = mockOf(['findByItemId', 'findByIds', 'findDistinctItemIds'], {
      findByItemId: [member('m1')],
      findByIds: [member('m1'), member('m2', { itemId: 'other', publicKey: KEY_B })],
      findDistinctItemIds: [ITEM_ID],
    });
    links = mockOf(['findByMemberIds', 'updateHealth'], {
      findByMemberIds: [link('l1', 'm1', 'm2')],
      updateHealth: 'down',
    });
    networks = mockOf(['findByIds'], { findByIds: [network()] });
    changes = mockOf(['deleteFinishedOlderThan']);
    summaries = mockOf(['findByItemId', 'upsert'], { findByItemId: summary() });
    subscriptions = mockOf(['findById'], { findById: { id: SUB_ID, userId: USER_ID } });
    items = mockOf(['findByIdAndSubscriptionId'], { findByIdAndSubscriptionId: item() });
    addons = mockOf(['findActiveBySubscriptionId'], { findActiveBySubscriptionId: [interconnectRow()] });
    samples = mockOf(['insertMany', 'findInWindow'], { findInWindow: [] });
    host = mockOf(['detect'], { detect: detect() });
    reconciler = { trigger: jest.fn(), updatePublicKey: jest.fn(), notifyWireguard: jest.fn() };
    peerings = mockOf(['expirePending'], { expirePending: 0 });
    events = { linkUp: jest.fn(), linkDown: jest.fn() };
    notify = Object.assign(jest.fn(), { resolve: jest.fn() });
    sink = { forModule: jest.fn().mockReturnValue(notify), signalStateChange: jest.fn() };
    service = new InterconnectCollectService(
      members as never,
      links as never,
      networks as never,
      changes as never,
      summaries as never,
      subscriptions as never,
      items as never,
      addons as never,
      samples as never,
      { canExecute: jest.fn().mockResolvedValue(true) } as never,
      host as never,
      reconciler as never,
      peerings as never,
      events as never,
      sink as never,
    );
  });

  it('records link health, publishes link.up on the transition and stores metric samples', async () => {
    await service.collectItem(item() as never);

    expect(links.updateHealth).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({ status: 'up', rxBytes: 1000, txBytes: 2000 }),
    );
    expect(events.linkUp).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ linkId: 'l1', interfaceName: 'dic-0a1b2c3d' }),
    );
    expect(notify.resolve).toHaveBeenCalledWith({
      code: 'interconnect.link_down',
      recovery: { defaultMessage: expect.objectContaining({ en: expect.stringContaining('up again') }) },
    });
    // down -> up: the action center refreshes its "links down" to-dos.
    expect(sink.signalStateChange).toHaveBeenCalledTimes(1);
    expect(samples.insertMany).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          chartKey: 'interconnect_links_up',
          seriesKey: 'up',
          value: 1,
          subscriptionAddonId: 'sa-1',
        }),
        expect.objectContaining({ chartKey: 'interconnect_handshake_age', seriesKey: 'dic-0a1b2c3d' }),
      ]),
    );
  });

  it('publishes link.down with a notice when a link went down', async () => {
    links.updateHealth.mockResolvedValue('up');
    host.detect.mockResolvedValue(detect({ wireguard: [] }));

    await service.collectItem(item() as never);

    expect(events.linkDown).toHaveBeenCalledWith(USER_ID, expect.objectContaining({ linkId: 'l1' }));
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'interconnect.link_down', severity: 'warning' }),
    );
    expect(sink.signalStateChange).toHaveBeenCalledTimes(1);
  });

  it('does not refresh the action center while the link state stays the same', async () => {
    links.updateHealth.mockResolvedValue('up');

    await service.collectItem(item() as never);

    expect(sink.signalStateChange).not.toHaveBeenCalled();
  });

  it('forces a host change on drift (missing link interface) and follows key / WireGuard changes', async () => {
    host.detect.mockResolvedValue(detect({ links: [], publicKey: KEY_B, wireguardAvailable: false }));

    await service.collectItem(item() as never);

    expect(summaries.upsert).toHaveBeenCalledWith(
      ITEM_ID,
      SUB_ID,
      expect.objectContaining({ appliedHash: null, wireguardAvailable: false }),
    );
    expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID]);
    expect(reconciler.updatePublicKey).toHaveBeenCalledWith(ITEM_ID, KEY_B);
    expect(reconciler.notifyWireguard).toHaveBeenCalledWith(expect.anything(), false);
  });

  it('reconciles right away when FRR became available (the desired state now includes the FRR configuration)', async () => {
    const base = detect();

    host.detect.mockResolvedValue({ ...base, frr: { ...(base as { frr: object }).frr, installed: true } });

    await service.collectItem(item() as never);

    expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID]);
  });

  it('reports health from side A only (the other end skips)', async () => {
    links.findByMemberIds.mockResolvedValue([link('l1', 'm2', 'm1')]);

    await service.collectItem(item() as never);

    expect(links.updateHealth).not.toHaveBeenCalled();
  });

  it('runs the tenant job: reachable servers, invitation expiry, history retention', async () => {
    const now = new Date();

    await service.collectTenant({ tenantId: 'default', now, source: 'addon', sourceKey: 'interconnect' });

    expect(host.detect).toHaveBeenCalledTimes(1);
    expect(peerings.expirePending).toHaveBeenCalledWith(now);
    expect(changes.deleteFinishedOlderThan).toHaveBeenCalled();
  });

  it('serves metric charts of the service from the stored samples', async () => {
    samples.findInWindow.mockResolvedValue([
      {
        itemId: ITEM_ID,
        chartKey: 'interconnect_links_up',
        chartTitle: 'Interconnect links',
        unit: 'count',
        seriesKey: 'up',
        seriesLabel: 'Up',
        value: 2,
        collectedAt: new Date(),
      },
      {
        itemId: 'other',
        chartKey: 'interconnect_links_up',
        chartTitle: 'Interconnect links',
        unit: 'count',
        seriesKey: 'up',
        seriesLabel: 'Up',
        value: 9,
        collectedAt: new Date(),
      },
    ]);

    const charts = await service.getMetrics(SUB_ID, ITEM_ID, {
      range: '24h',
      from: new Date(0),
      to: new Date(),
      stepSeconds: 60,
    });

    expect(charts).toHaveLength(1);
    expect(charts[0].series[0].points.map(([, value]) => value)).toEqual([2]);
  });

  it('names the charts to come while there are no samples', async () => {
    samples.findInWindow.mockResolvedValue([]);

    const charts = await service.getMetrics(SUB_ID, ITEM_ID, {
      range: '24h',
      from: new Date(0),
      to: new Date(),
      stepSeconds: 60,
    });

    expect(charts.map((chart) => chart.title)).toContain('Interconnect links');
    expect(charts).toHaveLength(4);
    expect(charts.flatMap((chart) => chart.series).every((series) => series.points.length === 0)).toBe(true);
  });
});
