import { ConflictException } from '@nestjs/common';

import { INTERCONNECT_PSK_DIR } from '../constants/interconnect.constants';
import { computeHostDesiredState } from '../utils/interconnect-desired-state.utils';

import {
  ITEM_2,
  ITEM_ID,
  KEY_B,
  NETWORK_ID,
  SUB_2,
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
import { InterconnectReconcilerService, hostBundleHash, planOwnedRows } from './interconnect-reconciler.service';
import { InterconnectTransitSecretsService } from './interconnect-transit-secrets.service';

const LINK_ID = 'dddddddd-0000-4000-8000-000000000001';

function hostState(overrides: Record<string, unknown> = {}) {
  return {
    interfaces: [],
    routes: [],
    primaryInterface: 'eth0',
    dockerDetected: false,
    activeBackend: 'ufw',
    defaultBackend: 'ufw',
    privateNetworks: [],
    primaryNetworks: [],
    hostWarnings: [],
    ...overrides,
  };
}

describe('InterconnectReconcilerService', () => {
  const local = member('m1', { status: 'waiting', syncStatus: 'pending' });
  const peer = member('m2', { itemId: ITEM_2, subscriptionId: SUB_2, ipv4Address: '10.200.0.2', publicKey: KEY_B });
  let networks: Record<string, jest.Mock>;
  let members: Record<string, jest.Mock>;
  let links: Record<string, jest.Mock>;
  let subnets: Record<string, jest.Mock>;
  let policy: Record<string, jest.Mock>;
  let bgp: Record<string, jest.Mock>;
  let peerings: Record<string, jest.Mock>;
  let changes: Record<string, jest.Mock>;
  let summaries: Record<string, jest.Mock>;
  let subscriptions: Record<string, jest.Mock>;
  let items: Record<string, jest.Mock>;
  let addons: Record<string, jest.Mock>;
  let nm: Record<string, jest.Mock>;
  let guards: Record<string, jest.Mock>;
  let host: Record<string, jest.Mock>;
  let topology: Record<string, jest.Mock>;
  let events: Record<string, jest.Mock>;
  let secrets: InterconnectTransitSecretsService;
  let service: InterconnectReconcilerService;

  beforeEach(() => {
    networks = mockOf(['findByIds'], { findByIds: [network()] });
    members = mockOf(
      [
        'findByItemId',
        'findByNetworkIds',
        'findByIds',
        'findById',
        'transitionStatus',
        'updateState',
        'findDistinctItemIds',
      ],
      { findByItemId: [local], findByNetworkIds: [local, peer], findByIds: [], transitionStatus: true },
    );
    links = mockOf(['findByNetworkIds', 'findByMemberIds', 'markPskApplied', 'bumpPskGeneration'], {
      findByNetworkIds: [link(LINK_ID, 'm1', 'm2')],
      findByMemberIds: [link(LINK_ID, 'm1', 'm2')],
    });
    subnets = mockOf(['findByNetworkIds'], { findByNetworkIds: [] });
    policy = mockOf(['findByNetworkIds'], { findByNetworkIds: [] });
    bgp = mockOf(['findByMemberIds'], { findByMemberIds: [] });
    peerings = mockOf(['findActiveByNetworkIds'], { findActiveByNetworkIds: [] });
    changes = mockOf(['create', 'transitionStatus'], { create: { id: 'change-1' } });
    summaries = mockOf(['findByItemId', 'upsert', 'findWithoutTooling', 'findAllItems', 'deleteByItemId'], {
      findByItemId: summary(),
      findWithoutTooling: [],
      findAllItems: [],
    });
    subscriptions = mockOf(['findById'], { findById: { id: SUB_ID, userId: USER_ID, status: 'active' } });
    items = mockOf(['findByIdAndSubscriptionId'], { findByIdAndSubscriptionId: item() });
    addons = mockOf(['findActiveBySubscriptionId'], { findActiveBySubscriptionId: [interconnectRow()] });
    nm = mockOf(['detect', 'listOwned', 'applyOwnedChange'], {
      detect: hostState(),
      listOwned: { rules: [], entries: [] },
      applyOwnedChange: { status: 'applied', changeId: 'nm-1' },
    });
    guards = mockOf(['readinessOf', 'whenReady'], { readinessOf: 'ready', whenReady: 'ready' });
    host = {
      installFrr: jest.fn(),
      startTooling: jest.fn().mockReturnValue(true),
      toolingFailure: jest.fn().mockReturnValue(null),
      isToolingBusy: jest.fn().mockReturnValue(false),
    };
    topology = mockOf(['refreshLinksOf'], { refreshLinksOf: { itemIds: [] } });
    events = { memberJoined: jest.fn(), memberFailed: jest.fn() };
    secrets = new InterconnectTransitSecretsService();
    service = new InterconnectReconcilerService(
      networks as never,
      members as never,
      links as never,
      subnets as never,
      policy as never,
      bgp as never,
      peerings as never,
      changes as never,
      summaries as never,
      subscriptions as never,
      items as never,
      addons as never,
      nm as never,
      guards as never,
      host as never,
      topology as never,
      secrets,
      events as never,
    );
    jest.spyOn(service, 'trigger').mockImplementation(() => undefined);
  });

  afterEach(() => service.onModuleDestroy());

  it('tells whether a server runs the current policy', async () => {
    expect(await service.isApplied(ITEM_ID)).toBe(false);

    await service.reconcileItem(ITEM_ID);
    const appliedHash = summaries.upsert.mock.calls.map(([, , patch]) => patch.appliedHash).find(Boolean);

    expect(appliedHash).toMatch(/^[0-9a-f]{64}$/);
    summaries.findByItemId.mockResolvedValue(summary({ appliedHash }));
    nm.applyOwnedChange.mockClear();
    expect(await service.isApplied(ITEM_ID)).toBe(true);
    expect(nm.applyOwnedChange).not.toHaveBeenCalled();

    // A changed policy counts only once the server has confirmed it.
    networks.findByIds.mockResolvedValue([network({ defaultPolicy: 'deny' })]);
    expect(await service.isApplied(ITEM_ID)).toBe(false);

    members.findByItemId.mockResolvedValue([]);
    expect(await service.isApplied(ITEM_ID)).toBe(false);
  });

  it('applies the host bundle through the Network Manager pipeline and marks members active', async () => {
    expect(await service.reconcileItem(ITEM_ID)).toBe('applied');

    const [target, owner, plan] = nm.applyOwnedChange.mock.calls[0];

    expect(target).toEqual({ subscriptionId: SUB_ID, itemId: ITEM_ID });
    expect(owner).toEqual({ module: 'interconnect', ref: 'host' });
    expect(plan.apply).toBe('/usr/local/sbin/decabill-interconnect-apply');
    expect(plan.rollback).toBe(plan.apply);
    expect(plan.sensitive).toBe(false);
    expect(plan.files.map((file: { path: string }) => file.path)).toEqual([
      '/etc/decabill/interconnect/interconnect.conf',
      '/etc/decabill/interconnect/policy.nft',
      '/etc/decabill/interconnect/frr/frr.conf',
    ]);
    // Opening of the WireGuard port from the peer, mesh input on dic-*.
    expect(plan.addRules).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ref: LINK_ID, protocol: 'udp', port: '51820', source: '203.0.113.20/32' }),
        expect.objectContaining({ ref: 'host', inInterface: 'dic-*' }),
      ]),
    );
    expect(summaries.upsert).toHaveBeenCalledWith(
      ITEM_ID,
      SUB_ID,
      expect.objectContaining({ appliedHash: expect.stringMatching(/^[0-9a-f]{64}$/) }),
    );
    expect(members.transitionStatus).toHaveBeenCalledWith(
      'm1',
      expect.arrayContaining(['waiting', 'joining']),
      'active',
      expect.anything(),
    );
    expect(events.memberJoined).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ memberId: 'm1', networkId: NETWORK_ID }),
    );
    expect(changes.transitionStatus).toHaveBeenCalledWith('change-1', ['pending'], 'applied', { nmChangeId: 'nm-1' });
  });

  it('resolves notices with recovery notices (joined, WireGuard available) and raises them on failure', async () => {
    const notify = Object.assign(jest.fn(), { resolve: jest.fn() });
    const sink = { forModule: jest.fn().mockReturnValue(notify) };

    (service as unknown as { notificationSink: unknown }).notificationSink = sink;

    expect(await service.reconcileItem(ITEM_ID)).toBe('applied');
    expect(sink.forModule).toHaveBeenCalledWith('interconnect', { subscriptionId: SUB_ID, itemId: ITEM_ID });
    expect(notify.resolve).toHaveBeenCalledWith({
      code: 'interconnect.join_failed',
      recovery: { defaultMessage: expect.objectContaining({ en: 'The server joined its Interconnect network.' }) },
    });

    service.notifyWireguard(item() as never, true);
    expect(notify.resolve).toHaveBeenCalledWith({
      code: 'interconnect.wireguard_unavailable',
      recovery: { defaultMessage: expect.objectContaining({ en: 'WireGuard is available on this server again.' }) },
    });

    service.notifyWireguard(item() as never, false);
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'interconnect.wireguard_unavailable', severity: 'warning' }),
    );
  });

  it('reports subnets the server announces but cannot reach', async () => {
    subnets.findByNetworkIds.mockResolvedValue([
      { id: 's-1', networkId: NETWORK_ID, memberId: 'm1', cidr: '10.201.0.0/24', metric: 100 },
      { id: 's-2', networkId: NETWORK_ID, memberId: 'm1', cidr: '10.30.0.0/24', metric: 100 },
      { id: 's-3', networkId: NETWORK_ID, memberId: 'm2', cidr: '10.40.0.0/24', metric: 100 },
    ]);
    nm.detect.mockResolvedValue(
      hostState({
        routes: [
          { destination: 'default', device: 'eth0' },
          { destination: '10.30.0.0/24', device: 'enp7s0' },
        ],
      }),
    );

    await service.reconcileItem(ITEM_ID);

    const { hostWarnings } = summaries.upsert.mock.calls.map((call) => call[2]).find((patch) => patch.hostWarnings);

    expect(hostWarnings).toEqual([
      expect.objectContaining({
        code: 'INTERCONNECT_SUBNET_UNREACHABLE',
        params: { subnetId: 's-1', cidr: '10.201.0.0/24' },
      }),
    ]);
  });

  it('skips the host change when the desired bundle is unchanged (idempotent)', async () => {
    await service.reconcileItem(ITEM_ID);

    const hash = summaries.upsert.mock.calls.find((call) => call[2].appliedHash)?.[2].appliedHash;
    const [, , plan] = nm.applyOwnedChange.mock.calls[0];

    nm.applyOwnedChange.mockClear();
    summaries.findByItemId.mockResolvedValue(summary({ appliedHash: hash }));
    nm.listOwned.mockResolvedValue({
      rules: plan.addRules.map((rule: Record<string, unknown>) => ({
        ref: rule['ref'],
        spec: {
          action: 'allow',
          protocol: rule['protocol'],
          portFrom: rule['port'] ? Number(rule['port']) : null,
          portTo: rule['port'] ? Number(rule['port']) : null,
          source: rule['source'] ?? null,
          family: rule['source'] ? 'ipv4' : 'both',
          comment: '',
          chain: rule['chain'],
          inInterface: rule['inInterface'] ?? null,
          outInterface: rule['outInterface'] ?? null,
          destination: null,
        },
      })),
      entries: [],
    });

    expect(await service.reconcileItem(ITEM_ID)).toBe('in_sync');
    expect(nm.applyOwnedChange).not.toHaveBeenCalled();
  });

  it('marks members of a suspended server unreachable without touching the host', async () => {
    items.findByIdAndSubscriptionId.mockResolvedValue(item({ suspendedAt: new Date() }));

    expect(await service.reconcileItem(ITEM_ID)).toBe('unreachable');
    expect(members.transitionStatus).toHaveBeenCalledWith('m1', expect.any(Array), 'unreachable', expect.anything());
    expect(nm.detect).not.toHaveBeenCalled();
  });

  it('waits for the Network Manager (members waiting) and installs its own tooling first', async () => {
    guards.readinessOf.mockResolvedValueOnce('pending');
    expect(await service.reconcileItem(ITEM_ID)).toBe('waiting');
    expect(nm.applyOwnedChange).not.toHaveBeenCalled();

    summaries.findByItemId.mockResolvedValue(summary({ toolingInstalled: false }));
    expect(await service.reconcileItem(ITEM_ID)).toBe('joining');
    expect(host.startTooling).toHaveBeenCalledWith(
      expect.objectContaining({ id: ITEM_ID }),
      'install',
      expect.anything(),
    );
    expect(members.transitionStatus).toHaveBeenCalledWith('m1', expect.any(Array), 'joining', expect.anything());

    // A finished (re)install forces one re-apply of the bundle (an updated apply program).
    const { onDone } = host.startTooling.mock.calls[0][2] as { onDone: (result: unknown) => Promise<void> };

    await onDone({ publicKey: null, wireguardAvailable: true });
    expect(summaries.upsert).toHaveBeenCalledWith(
      ITEM_ID,
      SUB_ID,
      expect.objectContaining({ toolingInstalled: true, appliedHash: null }),
    );
  });

  it('skips services without Interconnect and servers without memberships or host bundle', async () => {
    addons.findActiveBySubscriptionId.mockResolvedValueOnce([]);
    expect(await service.reconcileItem(ITEM_ID)).toBe('skipped');

    members.findByItemId.mockResolvedValueOnce([]);
    summaries.findByItemId.mockResolvedValueOnce(summary({ appliedHash: null }));
    expect(await service.reconcileItem(ITEM_ID)).toBe('skipped');
  });

  it('relays a new pre-shared key to both ends without persisting it, as a sensitive change', async () => {
    const pskLink = link(LINK_ID, 'm1', 'm2', { pskEnabled: true, pskGeneration: 1 });

    links.findByNetworkIds.mockResolvedValue([pskLink]);
    links.findByMemberIds.mockResolvedValue([pskLink]);

    expect(await service.reconcileItem(ITEM_ID)).toBe('applied');

    const [, , plan] = nm.applyOwnedChange.mock.calls[0];
    const pskFile = plan.files.find(
      (file: { path: string }) => file.path === `${INTERCONNECT_PSK_DIR}/dic-0a1b2c3d.key`,
    );

    expect(plan.sensitive).toBe(true);
    expect(pskFile?.content).toMatch(/^[A-Za-z0-9+/]{43}=\n$/);
    expect(links.markPskApplied).toHaveBeenCalledWith(LINK_ID, 'a', 1);

    const key = pskFile.content.trim();

    // The same key waits for the other end (process memory only) and is never written to a repository.
    expect(secrets.psk(LINK_ID, 1, false)).toBe(key);

    for (const repo of [links, members, changes, summaries]) {
      for (const mock of Object.values(repo)) {
        expect(JSON.stringify(mock.mock.calls)).not.toContain(key);
      }
    }

    expect(JSON.stringify(nm.applyOwnedChange.mock.calls[0][2].details)).not.toContain(key);
  });

  it('starts a new key generation when the key is gone but the other end has it already', async () => {
    const pskLink = link(LINK_ID, 'm1', 'm2', { pskEnabled: true, pskGeneration: 2, pskAppliedB: 2 });

    links.findByNetworkIds.mockResolvedValue([pskLink]);
    links.findByMemberIds.mockResolvedValue([pskLink]);
    links.bumpPskGeneration.mockResolvedValue(3);

    await service.reconcileItem(ITEM_ID);

    expect(links.bumpPskGeneration).toHaveBeenCalledWith(LINK_ID);
    expect(links.markPskApplied).toHaveBeenCalledWith(LINK_ID, 'a', 3);
    expect(secrets.psk(LINK_ID, 3, false)).not.toBeNull();
  });

  it('retries busy servers later and marks failed joins (event, sync failed)', async () => {
    nm.applyOwnedChange.mockRejectedValueOnce(
      new ConflictException('Another network change is in progress for this service'),
    );
    expect(await service.reconcileItem(ITEM_ID)).toBe('busy');
    expect(events.memberFailed).not.toHaveBeenCalled();

    nm.applyOwnedChange.mockRejectedValueOnce(new ConflictException('The change could not be applied on the server'));
    expect(await service.reconcileItem(ITEM_ID)).toBe('failed');
    expect(members.transitionStatus).toHaveBeenCalledWith(
      'm1',
      ['waiting', 'joining'],
      'failed',
      expect.objectContaining({ syncStatus: 'failed' }),
    );
    expect(events.memberFailed).toHaveBeenCalledWith(USER_ID, expect.objectContaining({ memberId: 'm1' }));
    expect(changes.transitionStatus).toHaveBeenCalledWith(
      'change-1',
      ['pending'],
      'failed',
      expect.objectContaining({ nmChangeId: null }),
    );
  });

  it('cleans the host once the server left every network (empty bundle, hash cleared)', async () => {
    members.findByItemId.mockResolvedValue([]);
    members.findByNetworkIds.mockResolvedValue([]);
    links.findByNetworkIds.mockResolvedValue([]);
    links.findByMemberIds.mockResolvedValue([]);
    summaries.findByItemId.mockResolvedValue(summary({ appliedHash: 'a'.repeat(64) }));
    nm.listOwned.mockResolvedValue({ rules: [{ ref: LINK_ID, spec: { action: 'allow' } }], entries: [] });

    expect(await service.reconcileItem(ITEM_ID)).toBe('applied');

    const [, , plan] = nm.applyOwnedChange.mock.calls[0];

    expect(plan.removeRuleRefs).toEqual([LINK_ID]);
    expect(plan.addRules).toEqual([]);
    expect(summaries.upsert).toHaveBeenCalledWith(ITEM_ID, SUB_ID, expect.objectContaining({ appliedHash: null }));
  });

  it('lets Docker hosts forward mesh traffic and uses exact interfaces for firewalld', async () => {
    summaries.findByItemId.mockResolvedValue(summary({ firewallBackend: 'firewalld' }));
    nm.detect.mockResolvedValue(hostState({ dockerDetected: true, activeBackend: 'firewalld' }));

    await service.reconcileItem(ITEM_ID);

    const [, , plan] = nm.applyOwnedChange.mock.calls[0];

    expect(plan.files[0].content).toContain('docker-forward');
    expect(plan.addRules).toEqual(expect.arrayContaining([expect.objectContaining({ inInterface: 'dic-0a1b2c3d' })]));
    expect(plan.addRules.some((rule: { inInterface?: string }) => rule.inInterface === 'dic-*')).toBe(false);
  });

  it('resumes the join of servers without tooling in the job (joins are lost on restart), once per server', async () => {
    members.findDistinctItemIds = jest.fn().mockResolvedValue([]);
    summaries.findWithoutTooling.mockResolvedValue([{ itemId: ITEM_ID, subscriptionId: SUB_ID }]);
    const schedule = jest.spyOn(service, 'scheduleJoin').mockImplementation(() => undefined);

    await service.reconcileTenant();

    expect(schedule).toHaveBeenCalledWith(SUB_ID, ITEM_ID);

    (service as unknown as { joins: Map<string, AbortController> }).joins.set(
      `default:${ITEM_ID}`,
      new AbortController(),
    );
    schedule.mockClear();
    await service.reconcileTenant();

    expect(schedule).not.toHaveBeenCalled();
  });

  it('skips servers without Interconnect and deletes summaries of ended subscriptions in the job', async () => {
    members.findDistinctItemIds = jest.fn().mockResolvedValue([]);
    summaries.findWithoutTooling.mockResolvedValue([{ itemId: ITEM_ID, subscriptionId: SUB_ID }]);
    const schedule = jest.spyOn(service, 'scheduleJoin').mockImplementation(() => undefined);

    addons.findActiveBySubscriptionId.mockResolvedValueOnce([]);
    await service.reconcileTenant();
    expect(schedule).not.toHaveBeenCalled();

    subscriptions.findById.mockResolvedValue({ id: SUB_ID, userId: USER_ID, status: 'canceled' });
    summaries.findAllItems.mockResolvedValue([{ itemId: ITEM_ID, subscriptionId: SUB_ID }]);
    await service.reconcileTenant();
    expect(schedule).not.toHaveBeenCalled();
    expect(summaries.deleteByItemId).toHaveBeenCalledWith(ITEM_ID);
  });

  it('prepares a fresh server after the Network Manager is ready (tooling install without memberships)', async () => {
    summaries.findByItemId.mockResolvedValue(null);
    members.findByItemId.mockResolvedValue([]);

    expect(await service.prepareItem(SUB_ID, ITEM_ID)).toBe('joining');
    expect(summaries.upsert).toHaveBeenCalledWith(ITEM_ID, SUB_ID, {});
    expect(host.startTooling).toHaveBeenCalled();
  });
});

describe('planOwnedRows / hostBundleHash', () => {
  const state = computeHostDesiredState({
    itemId: ITEM_ID,
    networks: [network({ ipv6Cidr: null })],
    members: [member('m1'), member('m2', { itemId: ITEM_2, ipv4Address: '10.200.0.2', publicKey: KEY_B, role: 'hub' })],
    links: [link(LINK_ID, 'm1', 'm2')],
    subnets: [],
    policyRules: [],
  });

  it('adds every opening when nothing is owned yet and keeps unchanged references', () => {
    const plan = planOwnedRows(state, { rules: [], entries: [] });

    expect(plan.empty).toBe(false);
    expect(plan.removeRuleRefs).toEqual([]);
    expect(plan.addRules.length).toBe(state.openings.length);

    const changed = planOwnedRows(state, {
      rules: [
        {
          ref: 'stale-link',
          spec: { action: 'allow', protocol: 'udp', portFrom: 1, portTo: 1, source: null, family: 'both', comment: '' },
        },
      ],
      entries: [{ ref: 'host', kind: 'forwarding', spec: { family: 'ipv4' } }],
    });

    expect(changed.removeRuleRefs).toEqual(['stale-link']);
    expect(changed.removeEntryRefs).toEqual(['host']);
  });

  it('hashes without secrets: same desired state, same hash', () => {
    const keys = planOwnedRows(state, { rules: [], entries: [] }).desiredKeys;

    expect(hostBundleHash(state, keys)).toBe(hostBundleHash(state, [...keys]));
    expect(hostBundleHash(state, keys)).not.toBe(hostBundleHash({ ...state, links: [] }, keys));
  });
});
