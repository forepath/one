import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

import { CHANGE_ID, RULE_ID, detectOutput } from '../utils/__fixtures__/network-detect.fixtures';
import { parseNetworkHostState } from '../utils/network-manager-overview.utils';
import type { NetworkFirewallRuleSpec } from '../utils/network-manager-validation.utils';

import { NetworkManagerService, resolveNetworkManagerConfig, sameRule } from './network-manager.service';

const HTTPS: NetworkFirewallRuleSpec = {
  action: 'allow',
  protocol: 'tcp',
  portFrom: 443,
  portTo: 443,
  source: null,
  family: 'both',
  comment: '',
};

describe('NetworkManagerService', () => {
  const subscriptionsRepository = { findByIdOrThrow: jest.fn() };
  const subscriptionItemsRepository = { findByIdAndSubscriptionId: jest.fn() };
  const subscriptionAddonsRepository = { findActiveBySubscriptionId: jest.fn() };
  const servicePlansRepository = { findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'plan-1', name: 'Plan' }) };
  const addonModuleRegistry = { has: jest.fn().mockReturnValue(true) };
  const publisher = { publish: jest.fn() };
  const auditLog = { log: jest.fn().mockResolvedValue(undefined) };
  const host = {
    isToolingBusy: jest.fn().mockReturnValue(false),
    assertReachable: jest.fn().mockResolvedValue(undefined),
    detect: jest.fn(),
    tryBeginChange: jest.fn().mockReturnValue(true),
    endChange: jest.fn(),
    applyWithConfirmation: jest.fn(),
    applyDirect: jest.fn(),
    cleanupMarkers: jest.fn().mockResolvedValue(undefined),
    startTooling: jest.fn().mockReturnValue(true),
    runTooling: jest.fn().mockResolvedValue(undefined),
    recoverStaleChanges: jest.fn().mockResolvedValue([]),
  };
  let idCounter = 0;
  const rulesRepository = {
    findByItemId: jest.fn(),
    findByIdAndItemId: jest.fn(),
    build: jest.fn((params: Record<string, unknown>) => ({ id: params['id'] ?? `rule-${++idCounter}`, ...params })),
    saveMany: jest.fn().mockResolvedValue(undefined),
    deleteById: jest.fn().mockResolvedValue(undefined),
    deleteBySubscriptionId: jest.fn().mockResolvedValue(undefined),
  };
  const entriesRepository = {
    findByItemId: jest.fn().mockResolvedValue([]),
    findByIdAndItemId: jest.fn(),
    build: jest.fn((params: Record<string, unknown>) => ({ id: `entry-${++idCounter}`, ...params })),
    save: jest.fn().mockResolvedValue(undefined),
    deleteById: jest.fn().mockResolvedValue(undefined),
    deleteBySubscriptionId: jest.fn().mockResolvedValue(undefined),
  };
  const changesRepository = {
    create: jest.fn().mockResolvedValue({ id: CHANGE_ID }),
    transitionStatus: jest.fn().mockResolvedValue(true),
    findRecentByItemId: jest.fn().mockResolvedValue([]),
    findOpenByItemId: jest.fn().mockResolvedValue([]),
    findByIdsAndItemId: jest.fn().mockResolvedValue([]),
    deleteBySubscriptionId: jest.fn().mockResolvedValue(undefined),
  };
  const summariesRepository = {
    upsertSummary: jest.fn().mockResolvedValue(undefined),
    deleteBySubscriptionId: jest.fn().mockResolvedValue(undefined),
  };
  const service = new NetworkManagerService(
    subscriptionsRepository as never,
    subscriptionItemsRepository as never,
    subscriptionAddonsRepository as never,
    servicePlansRepository as never,
    addonModuleRegistry as never,
    publisher as never,
    auditLog as never,
    host as never,
    rulesRepository as never,
    entriesRepository as never,
    changesRepository as never,
    summariesRepository as never,
  );
  const customer = { userId: 'user-1' };
  const admin = { asAdmin: true, actorUserId: 'admin-1' };

  function moduleRow(defaults: Record<string, string> = {}) {
    return {
      status: 'active',
      addon: {
        id: 'addon-1',
        key: 'network-manager',
        name: 'Network Manager',
        moduleKey: 'network-manager',
        implementationType: 'module',
        configDefaultValues: defaults,
      },
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    idCounter = 0;
    addonModuleRegistry.has.mockReturnValue(true);
    host.tryBeginChange.mockReturnValue(true);
    host.detect.mockResolvedValue(parseNetworkHostState(detectOutput()));
    host.applyWithConfirmation.mockResolvedValue({ outcome: 'applied' });
    host.applyDirect.mockResolvedValue({ outcome: 'applied' });
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: 'active',
    });
    subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([moduleRow()]);
    subscriptionItemsRepository.findByIdAndSubscriptionId.mockResolvedValue({
      id: 'item-1',
      subscriptionId: 'sub-1',
      sshPrivateKey: 'KEY',
      providerReference: 'srv-1',
      provisioningStatus: 'active',
      serverInfoSnapshot: { publicIp: '203.0.113.10' },
    });
    rulesRepository.findByItemId.mockResolvedValue([]);
    entriesRepository.findByItemId.mockResolvedValue([]);
    changesRepository.create.mockResolvedValue({ id: CHANGE_ID });
    changesRepository.transitionStatus.mockResolvedValue(true);
    changesRepository.findOpenByItemId.mockResolvedValue([]);
    changesRepository.findByIdsAndItemId.mockResolvedValue([]);
    host.recoverStaleChanges.mockResolvedValue([]);
  });

  describe('access', () => {
    it('hides foreign services and services without the add-on', async () => {
      await expect(service.getOverview('sub-1', 'item-1', { userId: 'other' })).rejects.toBeInstanceOf(
        NotFoundException,
      );

      subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([]);
      await expect(service.getOverview('sub-1', 'item-1', customer)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('closes suspended services to customers only', async () => {
      subscriptionItemsRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'item-1',
        subscriptionId: 'sub-1',
        providerReference: 'srv-1',
        provisioningStatus: 'active',
        suspendedAt: new Date(),
      });

      await expect(service.getOverview('sub-1', 'item-1', customer)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.getOverview('sub-1', 'item-1', admin)).resolves.toBeDefined();
    });

    it('makes the Network Manager read-only for customers when the catalog add-on says so', async () => {
      subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([
        moduleRow({ NETWORK_CUSTOMER_ACCESS: 'read' }),
      ]);

      await expect(
        service.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect((await service.getOverview('sub-1', 'item-1', customer)).readOnly).toBe(true);
      expect((await service.getOverview('sub-1', 'item-1', admin)).readOnly).toBe(false);
      await expect(
        service.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, admin),
      ).resolves.toEqual({
        changeId: CHANGE_ID,
        status: 'applied',
      });
    });
  });

  it('builds the overview with protected ports and the active backend', async () => {
    const overview = await service.getOverview('sub-1', 'item-1', customer);

    expect(overview).toMatchObject({
      toolingInstalled: true,
      readOnly: false,
      rollbackSeconds: 120,
      sshPorts: [22],
      agentPort: 17443,
      protectedPorts: [22, 17443],
      primaryInterface: 'eth0',
      firewall: { active: 'ufw', defaultIncomingPolicy: 'deny' },
    });
    expect(summariesRepository.upsertSummary).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: 'item-1', firewallBackend: 'ufw', interfaceCount: 2 }),
    );
  });

  describe('firewall rules', () => {
    it('adds a rule, persisting it only after the confirmation', async () => {
      await expect(
        service.createRule(
          'sub-1',
          'item-1',
          { action: 'allow', protocol: 'tcp', port: '443', comment: 'HTTPS' },
          customer,
        ),
      ).resolves.toEqual({ changeId: CHANGE_ID, status: 'applied' });

      const [, change] = host.applyWithConfirmation.mock.calls[0];

      expect(change.apply).toMatch(
        /^ufw allow proto tcp from any to any port 443 comment 'decabill:[a-f0-9-]{36} HTTPS'$/,
      );
      expect(change.rollback).toBe('ufw delete allow proto tcp from any to any port 443 || true');
      expect(rulesRepository.saveMany).toHaveBeenCalledWith([
        expect.objectContaining({ backend: 'ufw', spec: expect.objectContaining({ portFrom: 443 }) }),
      ]);
      expect(changesRepository.transitionStatus).toHaveBeenCalledWith(CHANGE_ID, ['pending'], 'applied', {
        confirmedAt: expect.any(Date),
      });
      expect(publisher.publish).toHaveBeenCalledWith(
        'firewall_rule.created',
        expect.objectContaining({ itemId: 'item-1' }),
        'user-1',
      );
      expect(publisher.publish).toHaveBeenCalledWith(
        'network_change.applied',
        { subscriptionId: 'sub-1', itemId: 'item-1', changeId: CHANGE_ID, kind: 'firewall_rule.create' },
        'user-1',
      );
      expect(auditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({ process: 'network_manager.firewall_rule.create' }),
      );
      expect(host.endChange).toHaveBeenCalledWith('item-1');
    });

    it('does not persist a rule whose change was not confirmed', async () => {
      host.applyWithConfirmation.mockResolvedValue({ outcome: 'rollback_pending', error: 'not confirmed' });

      await expect(
        service.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer),
      ).resolves.toEqual({
        changeId: CHANGE_ID,
        status: 'rollback_pending',
      });
      expect(rulesRepository.saveMany).not.toHaveBeenCalled();
      expect(changesRepository.transitionStatus).toHaveBeenCalledWith(CHANGE_ID, ['pending'], 'rollback_pending', {
        error: 'not confirmed',
      });
    });

    it('answers a failed change with a conflict', async () => {
      host.applyWithConfirmation.mockResolvedValue({
        outcome: 'failed',
        error: 'The change could not be applied on the server',
      });

      await expect(
        service.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(rulesRepository.saveMany).not.toHaveBeenCalled();
      expect(host.endChange).toHaveBeenCalled();
    });

    it('never blocks SSH or the node agent', async () => {
      for (const port of ['22', '17443', '1-65535']) {
        await expect(
          service.createRule('sub-1', 'item-1', { action: 'deny', protocol: 'tcp', port }, customer),
        ).rejects.toBeInstanceOf(BadRequestException);
      }

      await expect(
        service.createRule('sub-1', 'item-1', { action: 'reject', protocol: 'any', source: '10.0.0.0/8' }, customer),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(host.applyWithConfirmation).not.toHaveBeenCalled();
    });

    it('rejects invalid input before touching the host', async () => {
      await expect(
        service.createRule(
          'sub-1',
          'item-1',
          { action: 'allow', protocol: 'tcp', port: '443', comment: "x'; reboot; '" },
          customer,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', source: '$(id)' } as never, customer),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(host.detect).not.toHaveBeenCalled();
    });

    it('needs the tooling and an installed firewall', async () => {
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ tooling: 'missing' })));
      await expect(
        service.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer),
      ).rejects.toBeInstanceOf(ConflictException);

      host.detect.mockResolvedValue(
        parseNetworkHostState(detectOutput({ os: 'debian 13', fw: '', ufwn: '', ufw: '' })),
      );
      await expect(
        service.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer),
      ).rejects.toThrow('No firewall is installed on the server');
    });

    describe('while the firewall is off', () => {
      const ufwOff = () => parseNetworkHostState(detectOutput({ fw: 'ufw installed inactive', ufwn: '', ufw: '' }));

      it('stores a ufw rule without rollback timer and records it as applied', async () => {
        host.detect.mockResolvedValue(ufwOff());

        await expect(
          service.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer),
        ).resolves.toEqual({ changeId: CHANGE_ID, status: 'applied' });

        expect(host.applyWithConfirmation).not.toHaveBeenCalled();
        expect(host.applyDirect.mock.calls[0][1].apply).toMatch(
          /^ufw allow proto tcp from any to any port 443 comment/,
        );
        expect(rulesRepository.saveMany).toHaveBeenCalledWith([expect.objectContaining({ backend: 'ufw' })]);
        expect(changesRepository.create).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'firewall_rule.create',
            details: expect.objectContaining({ inEffect: false }),
          }),
        );
        expect(publisher.publish).toHaveBeenCalledWith('firewall_rule.created', expect.anything(), 'user-1');
        expect(publisher.publish).toHaveBeenCalledWith('network_change.applied', expect.anything(), 'user-1');
        expect(auditLog.log).toHaveBeenCalledWith(
          expect.objectContaining({ process: 'network_manager.firewall_rule.create' }),
        );
      });

      it('still refuses rules that would lock SSH or the node agent out once enabled', async () => {
        host.detect.mockResolvedValue(ufwOff());

        await expect(
          service.createRule('sub-1', 'item-1', { action: 'deny', protocol: 'tcp', port: '22' }, customer),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(host.applyDirect).not.toHaveBeenCalled();
      });

      it('uses the permanent firewalld configuration when firewalld is not running', async () => {
        host.detect.mockResolvedValue(
          parseNetworkHostState(
            detectOutput({ os: 'rocky 9.5 rhel centos fedora', fw: 'firewalld installed inactive', ufwn: '', ufw: '' }),
          ),
        );

        await service.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer);

        expect(host.applyDirect.mock.calls[0][1].apply).toBe(
          `firewall-offline-cmd -q --add-rich-rule='rule port port="443" protocol="tcp" accept'`,
        );
      });

      it('rewrites the Decabill nftables file without loading it', async () => {
        host.detect.mockResolvedValue(
          parseNetworkHostState(
            detectOutput({ os: 'debian 13', fw: 'nftables installed inactive', ufwn: '', ufw: '' }),
          ),
        );

        await service.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer);

        const [, change] = host.applyDirect.mock.calls[0];

        expect(change.apply).toBe('');
        expect(change.files[0].content).toMatch(/tcp dport 443 accept comment "decabill:[a-f0-9-]{36}"/);
      });

      it('keeps using the backend that already holds stored rules', async () => {
        host.detect.mockResolvedValue(
          parseNetworkHostState(
            detectOutput({ fw: 'ufw installed inactive\nnftables installed inactive', ufwn: '', ufw: '' }),
          ),
        );
        rulesRepository.findByItemId.mockResolvedValue([
          { id: RULE_ID, backend: 'nftables', spec: { ...HTTPS, portFrom: 80, portTo: 80 }, isProtected: false },
        ]);

        await service.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer);

        expect(host.applyDirect.mock.calls[0][1].files[0].content).toContain(`decabill:${RULE_ID}`);
        expect((await service.getOverview('sub-1', 'item-1', customer)).firewall).toMatchObject({
          active: null,
          rulesBackend: 'nftables',
        });
      });

      it('removes a stored rule without rollback timer', async () => {
        host.detect.mockResolvedValue(ufwOff());
        rulesRepository.findByIdAndItemId.mockResolvedValue({
          id: RULE_ID,
          backend: 'ufw',
          spec: HTTPS,
          isProtected: false,
        });

        await service.deleteRule('sub-1', 'item-1', RULE_ID, customer);

        expect(host.applyDirect.mock.calls[0][1].apply).toBe(
          'ufw delete allow proto tcp from any to any port 443 || true',
        );
        expect(rulesRepository.deleteById).toHaveBeenCalledWith(RULE_ID);
      });

      it('enables the firewall of the stored rules (they stay, protected allows are added)', async () => {
        host.detect.mockResolvedValue(
          parseNetworkHostState(
            detectOutput({ fw: 'ufw installed inactive\nnftables installed inactive', ufwn: '', ufw: '' }),
          ),
        );
        rulesRepository.findByItemId.mockResolvedValue([
          { id: RULE_ID, backend: 'nftables', spec: HTTPS, isProtected: false },
        ]);

        await service.enableFirewall('sub-1', 'item-1', { ports: [{ port: 443, protocol: 'tcp' }] }, customer);

        const [, change] = host.applyWithConfirmation.mock.calls[0];

        expect(change.files[0].content).toContain(`decabill:${RULE_ID}`);
        expect(change.files[0].content).toContain('tcp dport { 22, 17443 } accept');
        // 443 is covered by the stored rule: not added twice.
        expect(rulesRepository.saveMany).toHaveBeenCalledWith([]);
      });
    });

    it('allows one change per service at a time', async () => {
      host.tryBeginChange.mockReturnValue(false);

      await expect(service.disableFirewall('sub-1', 'item-1', customer)).rejects.toThrow(
        'Another network change is in progress',
      );
      expect(host.endChange).not.toHaveBeenCalled();
    });

    it('keeps protected rules', async () => {
      rulesRepository.findByIdAndItemId.mockResolvedValue({
        id: RULE_ID,
        backend: 'ufw',
        spec: HTTPS,
        isProtected: true,
      });

      await expect(service.deleteRule('sub-1', 'item-1', RULE_ID, customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('removes a rule of the active backend on the host', async () => {
      rulesRepository.findByIdAndItemId.mockResolvedValue({
        id: RULE_ID,
        backend: 'ufw',
        spec: HTTPS,
        isProtected: false,
      });

      await service.deleteRule('sub-1', 'item-1', RULE_ID, customer);

      const [, change] = host.applyWithConfirmation.mock.calls[0];

      expect(change.apply).toBe('ufw delete allow proto tcp from any to any port 443 || true');
      expect(rulesRepository.deleteById).toHaveBeenCalledWith(RULE_ID);
      expect(publisher.publish).toHaveBeenCalledWith(
        'firewall_rule.deleted',
        expect.objectContaining({ ruleId: RULE_ID }),
        'user-1',
      );
    });

    it('forgets a rule of a firewall that is not running without touching the host', async () => {
      rulesRepository.findByIdAndItemId.mockResolvedValue({
        id: RULE_ID,
        backend: 'firewalld',
        spec: HTTPS,
        isProtected: false,
      });

      await expect(service.deleteRule('sub-1', 'item-1', RULE_ID, customer)).resolves.toEqual({
        changeId: CHANGE_ID,
        status: 'applied',
      });
      expect(host.applyWithConfirmation).not.toHaveBeenCalled();
      expect(rulesRepository.deleteById).toHaveBeenCalledWith(RULE_ID);
    });
  });

  describe('enable / disable', () => {
    it('enables ufw with protected and requested ports', async () => {
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ fw: 'ufw installed inactive', ufwn: '' })));

      await service.enableFirewall(
        'sub-1',
        'item-1',
        {
          ports: [
            { port: 443, protocol: 'tcp' },
            { port: 22, protocol: 'tcp' },
          ],
        },
        customer,
      );

      const [, change] = host.applyWithConfirmation.mock.calls[0];
      const saved = rulesRepository.saveMany.mock.calls[0][0] as Array<{
        spec: NetworkFirewallRuleSpec;
        isProtected: boolean;
      }>;

      expect(saved.map((row) => [row.spec.portFrom, row.isProtected])).toEqual([
        [22, true],
        [17443, true],
        [443, false],
      ]);
      expect(change.apply.split('\n')[0]).toBe('ufw default deny incoming');
      expect(change.apply).toContain('ufw --force enable');
      expect(change.rollback).toBe('ufw --force disable');
    });

    it('enables the Decabill nftables table on Debian (protected ports in the file, no protected rows)', async () => {
      host.detect.mockResolvedValue(
        parseNetworkHostState(detectOutput({ os: 'debian 13', fw: 'nftables installed inactive', ufwn: '', ufw: '' })),
      );

      await service.enableFirewall('sub-1', 'item-1', { ports: [{ port: 80, protocol: 'tcp' }] }, customer);

      const [, change] = host.applyWithConfirmation.mock.calls[0];

      expect(change.files[0].content).toContain('tcp dport { 22, 17443 } accept');
      expect(change.files[0].content).toMatch(/tcp dport 80 accept comment "decabill:[a-f0-9-]{36}"/);
      expect((rulesRepository.saveMany.mock.calls[0][0] as unknown[]).length).toBe(1);
    });

    it('refuses to enable a second firewall', async () => {
      await expect(service.enableFirewall('sub-1', 'item-1', { ports: [] }, customer)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('disables the active firewall', async () => {
      await service.disableFirewall('sub-1', 'item-1', customer);

      expect(host.applyWithConfirmation.mock.calls[0][1]).toMatchObject({
        apply: 'ufw --force disable',
        rollback: 'ufw --force enable',
      });
    });
  });

  describe('network', () => {
    it('adds an address through the state file', async () => {
      await service.addAddress('sub-1', 'item-1', { interface: 'eth0', address: '198.51.100.5' }, customer);

      const [, change] = host.applyWithConfirmation.mock.calls[0];

      expect(change.files[0].content).toContain('addr eth0 198.51.100.5/32');
      expect(change.rollback).toContain('ip addr del 198.51.100.5/32 dev eth0');
      expect(entriesRepository.save).toHaveBeenCalled();
    });

    it('refuses unknown interfaces, existing routes and the primary interface going down', async () => {
      await expect(
        service.addAddress('sub-1', 'item-1', { interface: 'eth9', address: '198.51.100.5' }, customer),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.addRoute('sub-1', 'item-1', { destination: '10.20.0.0/16', gateway: '10.0.0.1' }, customer),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(service.setLinkState('sub-1', 'item-1', 'eth0', { state: 'down' }, customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(
        service.setLinkState('sub-1', 'item-1', 'eth0;id', { state: 'up' }, customer),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('brings a secondary interface down with an automatic way back', async () => {
      await service.setLinkState('sub-1', 'item-1', 'enp7s0', { state: 'down' }, customer);

      expect(host.applyWithConfirmation.mock.calls[0][1]).toMatchObject({
        apply: 'ip link set dev enp7s0 down',
        rollback: 'ip link set dev enp7s0 up',
      });
    });

    it('turns forwarding on with the previous value as rollback', async () => {
      await service.setForwarding('sub-1', 'item-1', { family: 'ipv4', enabled: true }, customer);

      const [, change] = host.applyWithConfirmation.mock.calls[0];

      expect(change.files[0].content).toContain('forward ipv4');
      expect(change.apply).toContain('sysctl -qw net.ipv4.ip_forward=1');
      expect(change.rollback).toContain('sysctl -qw net.ipv4.ip_forward=0');
    });

    it('removes only entries of the right kind', async () => {
      entriesRepository.findByIdAndItemId.mockResolvedValue({ id: 'entry-x', kind: 'route', spec: {} });

      await expect(service.removeAddress('sub-1', 'item-1', 'entry-x', customer)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('reconciliation', () => {
    const OTHER_ID = '9d0e1f2a-3b4c-4d5e-8f6a-7b8c9d0e1f2a';

    it('records rollbacks the host did by itself (once)', async () => {
      changesRepository.findOpenByItemId.mockResolvedValue([
        { id: CHANGE_ID, subscriptionId: 'sub-1', kind: 'firewall.enable', status: 'rollback_pending' },
      ]);
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ pending: `${CHANGE_ID}.rolledback` })));

      await service.getOverview('sub-1', 'item-1', customer);

      expect(changesRepository.transitionStatus).toHaveBeenCalledWith(
        CHANGE_ID,
        ['pending', 'rollback_pending'],
        'rolled_back',
      );
      expect(publisher.publish).toHaveBeenCalledWith(
        'network_change.rolled_back',
        { subscriptionId: 'sub-1', itemId: 'item-1', changeId: CHANGE_ID, kind: 'firewall.enable' },
        'user-1',
      );
      expect(host.cleanupMarkers).toHaveBeenCalledWith(expect.anything(), [CHANGE_ID]);
      expect(host.recoverStaleChanges).not.toHaveBeenCalled();
    });

    it('does not publish again when a concurrent reconciliation already recorded the rollback', async () => {
      changesRepository.findOpenByItemId.mockResolvedValue([
        { id: CHANGE_ID, subscriptionId: 'sub-1', kind: 'firewall.enable', status: 'rollback_pending' },
      ]);
      changesRepository.transitionStatus.mockResolvedValue(false);
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ pending: `${CHANGE_ID}.rolledback` })));

      await service.getOverview('sub-1', 'item-1', customer);

      expect(publisher.publish).not.toHaveBeenCalledWith(
        'network_change.rolled_back',
        expect.anything(),
        expect.anything(),
      );
    });

    it('rolls back stale pending changes whose timer is gone (e.g. after a reboot)', async () => {
      changesRepository.findOpenByItemId.mockResolvedValue([
        { id: CHANGE_ID, subscriptionId: 'sub-1', kind: 'route.add', status: 'rollback_pending' },
      ]);
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ pending: `${CHANGE_ID}.pending` })));
      host.recoverStaleChanges.mockResolvedValue([CHANGE_ID]);

      await service.getOverview('sub-1', 'item-1', customer);

      expect(host.recoverStaleChanges).toHaveBeenCalled();
      expect(changesRepository.transitionStatus).toHaveBeenCalledWith(
        CHANGE_ID,
        ['pending', 'rollback_pending'],
        'rolled_back',
      );
      expect(publisher.publish).toHaveBeenCalledWith(
        'network_change.rolled_back',
        expect.objectContaining({ changeId: CHANGE_ID }),
        'user-1',
      );
    });

    it('lets a change through once the stale change was rolled back, and refuses while a rollback timer runs', async () => {
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ pending: `${CHANGE_ID}.pending` })));
      host.recoverStaleChanges.mockResolvedValue([CHANGE_ID]);

      await expect(service.disableFirewall('sub-1', 'item-1', customer)).resolves.toEqual({
        changeId: CHANGE_ID,
        status: 'applied',
      });

      host.recoverStaleChanges.mockResolvedValue([]);
      await expect(service.disableFirewall('sub-1', 'item-1', customer)).rejects.toThrow(
        'still waiting for its rollback',
      );
    });

    it('settles changes left pending by an API restart from the host markers', async () => {
      changesRepository.findOpenByItemId.mockResolvedValue([
        { id: CHANGE_ID, subscriptionId: 'sub-1', kind: 'route.add', status: 'pending' },
        { id: OTHER_ID, subscriptionId: 'sub-1', kind: 'route.add', status: 'pending' },
      ]);
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ pending: `${CHANGE_ID}.confirmed` })));

      await service.getOverview('sub-1', 'item-1', customer);

      expect(changesRepository.transitionStatus).toHaveBeenCalledWith(
        CHANGE_ID,
        ['pending', 'rollback_pending'],
        'applied',
        {
          confirmedAt: expect.any(Date),
        },
      );
      expect(changesRepository.transitionStatus).toHaveBeenCalledWith(
        OTHER_ID,
        ['pending', 'rollback_pending'],
        'failed',
        {
          error: 'Outcome unknown',
        },
      );
      expect(host.cleanupMarkers).toHaveBeenCalledWith(expect.anything(), [CHANGE_ID]);
    });

    it('keeps the markers of a recent pending change (its own request records the outcome)', async () => {
      changesRepository.findByIdsAndItemId.mockResolvedValue([
        { id: CHANGE_ID, subscriptionId: 'sub-1', kind: 'route.add', status: 'pending', createdAt: new Date() },
      ]);
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ pending: `${CHANGE_ID}.confirmed` })));

      await service.getOverview('sub-1', 'item-1', customer);

      expect(changesRepository.transitionStatus).not.toHaveBeenCalled();
      expect(host.cleanupMarkers).toHaveBeenCalledWith(expect.anything(), []);
    });
  });

  it('answers a change refused by the host lock (another replica) with a conflict', async () => {
    host.applyWithConfirmation.mockResolvedValue({
      outcome: 'busy',
      error: 'Another network change is in progress for this service',
    });

    await expect(service.disableFirewall('sub-1', 'item-1', customer)).rejects.toThrow(
      'Another network change is in progress',
    );
    expect(changesRepository.transitionStatus).toHaveBeenCalledWith(CHANGE_ID, ['pending'], 'failed', {
      error: 'Another network change is in progress for this service',
    });
  });

  it('reads the config from the live catalog add-on, never from order-time snapshots', async () => {
    subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([
      { ...moduleRow({ NETWORK_CUSTOMER_ACCESS: 'Read' }), configSnapshot: { NETWORK_CUSTOMER_ACCESS: 'write' } },
    ]);

    expect((await service.getOverview('sub-1', 'item-1', customer)).readOnly).toBe(true);

    subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([
      { ...moduleRow({}), configSnapshot: { NETWORK_CUSTOMER_ACCESS: 'read', NETWORK_ROLLBACK_SECONDS: '600' } },
    ]);

    expect(await service.getOverview('sub-1', 'item-1', customer)).toMatchObject({
      readOnly: false,
      rollbackSeconds: 120,
    });
  });

  describe('teardown', () => {
    it('removes Decabill rows at the end of the subscription without touching the server', async () => {
      await service.teardown({ subscriptionId: 'sub-1', itemId: 'item-1', reason: 'subscription-teardown' });

      expect(rulesRepository.deleteBySubscriptionId).toHaveBeenCalledWith('sub-1');
      expect(entriesRepository.deleteBySubscriptionId).toHaveBeenCalledWith('sub-1');
      expect(host.runTooling).not.toHaveBeenCalled();
    });

    it('uninstalls on deactivation only when configured', async () => {
      await service.teardown({ subscriptionId: 'sub-1', itemId: 'item-1', reason: 'deactivation', configDefaults: {} });
      expect(host.startTooling).not.toHaveBeenCalled();

      await service.teardown({
        subscriptionId: 'sub-1',
        itemId: 'item-1',
        reason: 'deactivation',
        configDefaults: { NETWORK_UNINSTALL_ON_DEACTIVATION: 'TRUE' },
      });
      expect(host.startTooling).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'item-1' }),
        'uninstall',
        expect.any(Function),
      );
      expect(host.runTooling).not.toHaveBeenCalled();
      expect(rulesRepository.deleteBySubscriptionId).not.toHaveBeenCalled();
    });

    it('never fails a deactivation because of the uninstall', async () => {
      host.assertReachable.mockRejectedValueOnce(new Error('unreachable'));

      await expect(
        service.teardown({
          subscriptionId: 'sub-1',
          itemId: 'item-1',
          reason: 'deactivation',
          configDefaults: { NETWORK_UNINSTALL_ON_DEACTIVATION: 'yes' },
        }),
      ).resolves.toBeUndefined();
    });
  });

  it('resolves the catalog config with clamps', () => {
    expect(resolveNetworkManagerConfig(null)).toEqual({
      customerAccess: 'write',
      rollbackSeconds: 120,
      uninstallOnDeactivation: false,
    });
    expect(
      resolveNetworkManagerConfig({
        NETWORK_CUSTOMER_ACCESS: 'READ',
        NETWORK_ROLLBACK_SECONDS: '5',
        NETWORK_UNINSTALL_ON_DEACTIVATION: 'true',
      }),
    ).toEqual({ customerAccess: 'read', rollbackSeconds: 60, uninstallOnDeactivation: true });
    expect(resolveNetworkManagerConfig({ NETWORK_ROLLBACK_SECONDS: '9999' }).rollbackSeconds).toBe(600);
    expect(sameRule(HTTPS, { ...HTTPS, comment: 'x' })).toBe(true);
  });
});
