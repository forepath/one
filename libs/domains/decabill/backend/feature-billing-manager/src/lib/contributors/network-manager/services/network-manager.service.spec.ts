import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

import { CHANGE_ID, RULE_ID, bondHostDetectOutput, detectOutput } from '../utils/__fixtures__/network-detect.fixtures';
import {
  clearNetworkInterfaceOwners,
  registerNetworkInterfaceOwner,
} from '../utils/network-manager-interface-owners.utils';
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
  const addonModuleRegistry = {
    has: jest.fn().mockReturnValue(true),
    get: jest.fn((key: string) => (key === 'interconnect' ? { displayName: 'Interconnect' } : undefined)),
  };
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
    toolingRunKind: jest.fn().mockReturnValue(null),
    toolingFailure: jest.fn().mockReturnValue(null),
  };
  let idCounter = 0;
  const rulesRepository = {
    findByItemId: jest.fn(),
    findByIdAndItemId: jest.fn(),
    build: jest.fn((params: Record<string, unknown>) => ({ id: params['id'] ?? `rule-${++idCounter}`, ...params })),
    saveMany: jest.fn().mockResolvedValue(undefined),
    deleteById: jest.fn().mockResolvedValue(undefined),
    deleteByIds: jest.fn().mockResolvedValue(undefined),
    deleteBySubscriptionId: jest.fn().mockResolvedValue(undefined),
    findByItemIdAndOwner: jest.fn().mockResolvedValue([]),
    deleteByItemIdAndOwner: jest.fn().mockResolvedValue(undefined),
  };
  const entriesRepository = {
    findByItemId: jest.fn().mockResolvedValue([]),
    findByIdAndItemId: jest.fn(),
    build: jest.fn((params: Record<string, unknown>) => ({ id: `entry-${++idCounter}`, ...params })),
    save: jest.fn().mockResolvedValue(undefined),
    saveMany: jest.fn().mockResolvedValue(undefined),
    deleteById: jest.fn().mockResolvedValue(undefined),
    deleteByIds: jest.fn().mockResolvedValue(undefined),
    deleteBySubscriptionId: jest.fn().mockResolvedValue(undefined),
    findByItemIdAndOwner: jest.fn().mockResolvedValue([]),
    deleteByItemIdAndOwner: jest.fn().mockResolvedValue(undefined),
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
    findByItemId: jest.fn().mockResolvedValue(null),
    upsertSummary: jest.fn().mockResolvedValue(undefined),
    deleteBySubscriptionId: jest.fn().mockResolvedValue(undefined),
  };
  const assignmentsRepository = {
    findByItemId: jest.fn().mockResolvedValue([]),
    update: jest.fn().mockResolvedValue(true),
    deleteBySubscriptionId: jest.fn().mockResolvedValue(undefined),
  };
  const presetsRepository = { findById: jest.fn().mockResolvedValue(null) };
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
    assignmentsRepository as never,
    presetsRepository as never,
    { findByItemId: jest.fn().mockResolvedValue(null) } as never,
  );
  const customer = { userId: 'user-1' };
  const admin = { asAdmin: true, actorUserId: 'admin-1' };

  function moduleRow(defaults: Record<string, string> = {}) {
    return {
      status: 'active',
      addon: {
        id: 'addon-1',
        key: 'network-manager',
        name: 'Network',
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
    host.toolingRunKind.mockReturnValue(null);
    host.toolingFailure.mockReturnValue(null);
    host.startTooling.mockReturnValue(true);
    summariesRepository.findByItemId.mockResolvedValue(null);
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

    it('refuses routes on the interfaces of another module', async () => {
      registerNetworkInterfaceOwner('dic-', 'interconnect', 'Interconnect');

      const state = parseNetworkHostState(detectOutput());

      host.detect.mockResolvedValue({
        ...state,
        interfaces: [
          ...state.interfaces,
          { ...state.interfaces[0], name: 'dic-44e4df8b', loopback: false, addresses: [] },
        ],
      });

      await expect(
        service.addRoute('sub-1', 'item-1', { destination: '10.9.0.0/16', interface: 'dic-44e4df8b' }, customer),
      ).rejects.toThrow('Managed by Interconnect');
      expect(host.applyWithConfirmation).not.toHaveBeenCalled();
      clearNetworkInterfaceOwners();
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

  describe('owned rows (module API)', () => {
    const IC = { module: 'interconnect', ref: 'member-1' };
    const LINK_ID = '7a1b2c3d-0000-4000-8000-000000000001';
    const ownedRule = (overrides: Record<string, unknown> = {}) => ({
      id: 'owned-1',
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      backend: 'ufw',
      spec: {
        action: 'allow',
        protocol: 'any',
        portFrom: null,
        portTo: null,
        source: null,
        family: 'both',
        comment: '',
        chain: 'input',
        inInterface: 'dic-*',
        outInterface: null,
        destination: null,
      },
      isProtected: false,
      ownerModule: 'interconnect',
      ownerRef: 'member-1',
      ...overrides,
    });

    it('refuses customer and admin removal of owned rules and entries ("Managed by <label>")', async () => {
      rulesRepository.findByIdAndItemId.mockResolvedValue(ownedRule());
      await expect(service.deleteRule('sub-1', 'item-1', 'owned-1', admin)).rejects.toThrow('Managed by Interconnect');

      entriesRepository.findByIdAndItemId.mockResolvedValue({
        id: 'entry-1',
        kind: 'masquerade',
        spec: { interface: 'eth0', source: '10.200.0.0/24', family: 'ipv4' },
        ownerModule: 'interconnect',
      });
      await expect(service.removeMasquerade('sub-1', 'item-1', 'entry-1', customer)).rejects.toThrow(
        'Managed by Interconnect',
      );

      entriesRepository.findByItemId.mockResolvedValue([
        { id: 'f1', kind: 'forwarding', spec: { family: 'ipv4' }, ownerModule: 'interconnect' },
      ]);
      await expect(
        service.setForwarding('sub-1', 'item-1', { family: 'ipv4', enabled: false }, customer),
      ).rejects.toThrow('Managed by Interconnect');
      expect(host.applyWithConfirmation).not.toHaveBeenCalled();
      expect(rulesRepository.deleteById).not.toHaveBeenCalled();
    });

    it('exposes owners in the overview', async () => {
      rulesRepository.findByItemId.mockResolvedValue([ownedRule({ id: RULE_ID })]);
      entriesRepository.findByItemId.mockResolvedValue([
        { id: 'f1', kind: 'forwarding', spec: { family: 'ipv4' }, ownerModule: 'interconnect' },
      ]);

      const overview = await service.getOverview('sub-1', 'item-1', customer);

      expect(overview.firewall.rules.find((rule) => rule.id === RULE_ID)).toMatchObject({
        owner: { module: 'interconnect', label: 'Interconnect' },
        inInterface: 'dic-*',
      });
      expect(overview.forwardingOwners).toEqual({
        ipv4: { module: 'interconnect', label: 'Interconnect' },
        ipv6: null,
      });
    });

    it('applies an owned change through the commit-confirm pipeline, appending the owner files and commands', async () => {
      const result = await service.applyOwnedChange('sub-1', 'item-1', IC, {
        kind: 'interconnect.member.join',
        addRules: [
          { action: 'allow', protocol: 'udp', port: '51820', source: '198.51.100.7', ref: LINK_ID },
          { action: 'allow', protocol: 'any', inInterface: 'dic-*' },
          { action: 'allow', protocol: 'any', chain: 'forward', inInterface: 'dic-*', outInterface: 'dic-*' },
        ],
        addEntries: [{ kind: 'forwarding', spec: { family: 'ipv4' } }],
        files: [{ path: '/etc/decabill/interconnect/interconnect.conf', content: 'wg dic-1 51820 1420\n' }],
        apply: '/usr/local/sbin/decabill-interconnect-apply',
        rollback: '/usr/local/sbin/decabill-interconnect-apply',
      });

      expect(result).toEqual({ changeId: CHANGE_ID, status: 'applied' });
      expect(host.tryBeginChange).toHaveBeenCalledWith('item-1');
      expect(host.endChange).toHaveBeenCalledWith('item-1');

      const [, change] = host.applyWithConfirmation.mock.calls[0];
      const applyLines = change.apply.split('\n');

      expect(applyLines[0]).toMatch(/^ufw allow proto udp from 198\.51\.100\.7\/32 to any port 51820 comment/);
      expect(applyLines[1]).toMatch(/^ufw allow in on dic-\+ from any to any comment/);
      expect(applyLines[2]).toMatch(/^ufw route allow in on dic-\+ out on dic-\+ from any to any comment/);
      expect(applyLines.slice(3)).toEqual([
        '/usr/local/sbin/decabill-network-apply',
        '/usr/local/sbin/decabill-interconnect-apply',
      ]);
      // Owner rollback first, then Network Manager's inverse commands.
      expect(change.rollback.split('\n')[0]).toBe('/usr/local/sbin/decabill-interconnect-apply');
      expect(change.rollback).toContain('ufw route delete allow in on dic-+ out on dic-+ from any to any || true');
      expect(change.rollback).toContain('sysctl -qw net.ipv4.ip_forward=0');
      expect(change.files.map((file: { path: string }) => file.path)).toEqual([
        '/etc/decabill/network/network.conf',
        '/etc/decabill/interconnect/interconnect.conf',
      ]);
      expect(changesRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'interconnect.member.join', asAdmin: false }),
      );
      expect(rulesRepository.saveMany).toHaveBeenCalledWith([
        expect.objectContaining({ ownerModule: 'interconnect', ownerRef: LINK_ID, backend: 'ufw' }),
        expect.objectContaining({ ownerModule: 'interconnect', ownerRef: 'member-1' }),
        expect.objectContaining({ ownerModule: 'interconnect', spec: expect.objectContaining({ chain: 'forward' }) }),
      ]);
      expect(entriesRepository.saveMany).toHaveBeenCalledWith([
        expect.objectContaining({ kind: 'forwarding', ownerModule: 'interconnect' }),
      ]);
      expect(auditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({ process: 'network_manager.owned_change.apply' }),
      );
    });

    it('marks changes with transit secrets as sensitive for the host runner (no stored payload)', async () => {
      await service.applyOwnedChange('sub-1', 'item-1', IC, {
        kind: 'interconnect.host.sync',
        files: [{ path: '/etc/decabill/interconnect/psk/dic-0a1b2c3d.key', content: 'secret\n' }],
        apply: '/usr/local/sbin/decabill-interconnect-apply',
        sensitive: true,
      });

      expect(host.applyWithConfirmation.mock.calls[0][1]).toMatchObject({ sensitive: true });
      expect(JSON.stringify(changesRepository.create.mock.calls[0][0])).not.toContain('secret');
    });

    it('skips ownership, customer access and suspension checks, but needs an active item and the tooling', async () => {
      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', userId: 'someone', status: 'active' });
      subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([
        moduleRow({ NETWORK_CUSTOMER_ACCESS: 'read' }),
      ]);
      subscriptionItemsRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'item-1',
        subscriptionId: 'sub-1',
        sshPrivateKey: 'KEY',
        providerReference: 'srv-1',
        provisioningStatus: 'active',
        suspendedAt: new Date(),
        serverInfoSnapshot: { publicIp: '203.0.113.10' },
      });

      await expect(
        service.applyOwnedChange('sub-1', 'item-1', IC, { kind: 'interconnect.x', apply: 'true' }),
      ).resolves.toEqual({ changeId: CHANGE_ID, status: 'applied' });

      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ tooling: 'missing' })));
      await expect(
        service.applyOwnedChange('sub-1', 'item-1', IC, { kind: 'interconnect.x', apply: 'true' }),
      ).rejects.toBeInstanceOf(ConflictException);

      subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([]);
      await expect(
        service.applyOwnedChange('sub-1', 'item-1', IC, { kind: 'interconnect.x', apply: 'true' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('validates owner input and refuses rules that would lock SSH out', async () => {
      await expect(
        service.applyOwnedChange('sub-1', 'item-1', { module: 'Bad Module', ref: 'x' }, { kind: 'x' }),
      ).rejects.toThrow('Invalid owner module');
      await expect(
        service.applyOwnedChange('sub-1', 'item-1', { module: 'network-manager', ref: 'x' }, { kind: 'x' }),
      ).rejects.toThrow('Invalid owner module');
      await expect(
        service.applyOwnedChange('sub-1', 'item-1', { module: 'interconnect', ref: 'a b' }, { kind: 'x' }),
      ).rejects.toThrow('Invalid owner reference');
      await expect(service.applyOwnedChange('sub-1', 'item-1', IC, { kind: 'X; reboot' })).rejects.toThrow(
        'Invalid change kind',
      );
      await expect(
        service.applyOwnedChange('sub-1', 'item-1', IC, {
          kind: 'x',
          files: [{ path: '/etc/decabill/network/firewall.nft', content: '' }],
        }),
      ).rejects.toThrow('Network Manager files');
      await expect(
        service.applyOwnedChange('sub-1', 'item-1', IC, {
          kind: 'x',
          addRules: [{ action: 'allow', protocol: 'any', inInterface: 'eth0; reboot' }],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.applyOwnedChange('sub-1', 'item-1', IC, {
          kind: 'x',
          addRules: [{ action: 'deny', protocol: 'tcp', port: '22' }],
        }),
      ).rejects.toThrow('protected port');
      expect(host.applyWithConfirmation).not.toHaveBeenCalled();
    });

    it('is idempotent: rows that exist already are a no-op without a change row', async () => {
      rulesRepository.findByItemId.mockResolvedValue([ownedRule()]);

      await expect(
        service.applyOwnedChange('sub-1', 'item-1', IC, {
          kind: 'interconnect.member.join',
          addRules: [{ action: 'allow', protocol: 'any', inInterface: 'dic-+' }],
        }),
      ).resolves.toEqual({ changeId: null, status: 'applied' });
      expect(changesRepository.create).not.toHaveBeenCalled();
      expect(host.applyWithConfirmation).not.toHaveBeenCalled();
      expect(host.endChange).toHaveBeenCalledWith('item-1');
    });

    it('removes owned rows by reference (host rule kept while another row needs it)', async () => {
      const customerCopy = { ...ownedRule({ id: 'customer-1', ownerModule: null, ownerRef: null }) };

      rulesRepository.findByItemId.mockResolvedValue([ownedRule(), ownedRule({ id: 'owned-2', ownerRef: 'member-2' })]);
      await service.applyOwnedChange('sub-1', 'item-1', IC, {
        kind: 'interconnect.member.leave',
        removeRuleRefs: ['member-2'],
      });
      // owned-1 has the same match: the ufw rule stays, only the row goes (no host work).
      expect(host.applyWithConfirmation).not.toHaveBeenCalled();
      expect(changesRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'interconnect.member.leave' }),
      );
      expect(rulesRepository.deleteByIds).toHaveBeenCalledWith(['owned-2']);

      host.applyWithConfirmation.mockClear();
      rulesRepository.findByItemId.mockResolvedValue([ownedRule(), customerCopy]);
      await service.applyOwnedChange('sub-1', 'item-1', IC, { kind: 'x', removeRuleRefs: ['member-1'] }, true);
      expect(rulesRepository.deleteByIds).toHaveBeenLastCalledWith(['owned-1']);

      rulesRepository.findByItemId.mockResolvedValue([ownedRule()]);
      host.applyWithConfirmation.mockClear();
      await service.applyOwnedChange('sub-1', 'item-1', IC, { kind: 'x' }, true);
      expect(host.applyWithConfirmation.mock.calls[0][1].apply).toBe(
        'ufw delete allow in on dic-+ from any to any || true',
      );
      expect(auditLog.log).toHaveBeenLastCalledWith(
        expect.objectContaining({ process: 'network_manager.owned_change.remove' }),
      );
    });

    it('lists and deletes owned rows of one service', async () => {
      rulesRepository.findByItemIdAndOwner.mockResolvedValue([ownedRule(), ownedRule({ subscriptionId: 'other' })]);

      const owned = await service.listOwnedRows('sub-1', 'item-1', 'interconnect');

      expect(owned.rules).toEqual([
        { id: 'owned-1', ref: 'member-1', backend: 'ufw', spec: expect.objectContaining({ inInterface: 'dic-*' }) },
      ]);

      await service.deleteOwnedRows('sub-1', 'item-1', 'interconnect');
      expect(rulesRepository.deleteByItemIdAndOwner).toHaveBeenCalledWith('item-1', 'interconnect');
      expect(entriesRepository.deleteByItemIdAndOwner).toHaveBeenCalledWith('item-1', 'interconnect');
    });

    it('detects the private networks including the provider private IP', async () => {
      subscriptionItemsRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'item-1',
        subscriptionId: 'sub-1',
        sshPrivateKey: 'KEY',
        providerReference: 'srv-1',
        provisioningStatus: 'active',
        serverInfoSnapshot: { publicIp: '203.0.113.10', privateIp: '10.0.0.2' },
      });

      const state = await service.detectForModule('sub-1', 'item-1');

      expect(state.privateNetworks[0]).toMatchObject({ interface: 'enp7s0', cidr: '10.0.0.0/16', providerMatch: true });
    });

    it('does not confirm private networks that other servers cannot share', async () => {
      subscriptionItemsRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'item-1',
        subscriptionId: 'sub-1',
        sshPrivateKey: 'KEY',
        providerReference: 'srv-1',
        provisioningStatus: 'active',
        serverInfoSnapshot: { publicIp: '203.0.113.10', privateIp: '10.0.0.2', isPrivateNetworkIsolated: true },
      });

      const state = await service.detectForModule('sub-1', 'item-1');

      expect(state.privateNetworks.some((network) => network.providerMatch)).toBe(false);
    });
  });

  describe('readiness', () => {
    it('is pending while installing, failed after a failed install, ready from the summary', async () => {
      host.toolingRunKind.mockReturnValue('install');
      await expect(service.readiness('sub-1', 'item-1')).resolves.toBe('pending');

      host.toolingRunKind.mockReturnValue(null);
      host.toolingFailure.mockReturnValue({ at: new Date(), message: 'exit 1' });
      await expect(service.readiness('sub-1', 'item-1')).resolves.toBe('failed');

      host.toolingFailure.mockReturnValue(null);
      summariesRepository.findByItemId.mockResolvedValue({ toolingInstalled: true });
      await expect(service.readiness('sub-1', 'item-1')).resolves.toBe('ready');
      expect(host.detect).not.toHaveBeenCalled();
    });

    it('checks the host live (cached) and restarts a lost install', async () => {
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ tooling: 'missing' })));

      await expect(service.readiness('sub-1', 'item-r1')).resolves.toBe('pending');
      expect(host.startTooling).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'item-1' }),
        'install',
        expect.any(Function),
      );
      await expect(service.readiness('sub-1', 'item-r1')).resolves.toBe('pending');
      expect(host.detect).toHaveBeenCalledTimes(1);

      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput()));
      await expect(service.readiness('sub-1', 'item-r2')).resolves.toBe('ready');
      expect(summariesRepository.upsertSummary).toHaveBeenCalledWith(
        expect.objectContaining({ toolingInstalled: true }),
      );
    });

    it('peeks without side effects (no detection, no install start)', async () => {
      host.toolingRunKind.mockReturnValue(null);
      host.toolingFailure.mockReturnValue(null);
      summariesRepository.findByItemId.mockResolvedValue(null);
      await expect(service.peekReadiness('item-p1')).resolves.toBe('pending');

      summariesRepository.findByItemId.mockResolvedValue({ toolingInstalled: true });
      await expect(service.peekReadiness('item-p1')).resolves.toBe('ready');

      host.toolingFailure.mockReturnValue({ at: new Date(), message: 'exit 1' });
      await expect(service.peekReadiness('item-p1')).resolves.toBe('failed');
      expect(host.detect).not.toHaveBeenCalled();
      expect(host.startTooling).not.toHaveBeenCalled();
    });

    it('is pending while the service or Network Manager is not active yet', async () => {
      subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([]);

      await expect(service.readiness('sub-1', 'item-r3')).resolves.toBe('pending');
      expect(host.startTooling).not.toHaveBeenCalled();
    });
  });

  it('keeps customer interface rules on known interfaces and owned interfaces untouchable', async () => {
    await expect(
      service.createRule(
        'sub-1',
        'item-1',
        { action: 'allow', protocol: 'tcp', port: '5432', inInterface: 'eth9' },
        customer,
      ),
    ).rejects.toThrow('Unknown interface');

    await service.createRule(
      'sub-1',
      'item-1',
      { action: 'allow', protocol: 'tcp', port: '5432', inInterface: 'enp7s0', source: '10.0.0.0/16' },
      customer,
    );
    expect(host.applyWithConfirmation.mock.calls[0][1].apply).toMatch(
      /^ufw allow in on enp7s0 proto tcp from 10\.0\.0\.0\/16 to any port 5432 comment/,
    );
    await expect(
      service.createRule(
        'sub-1',
        'item-1',
        { action: 'allow', protocol: 'any', inInterface: 'dic-*' } as never,
        customer,
      ),
    ).rejects.toThrow('Interface wildcards are not supported');
  });
  describe('bonds and VLANs', () => {
    const BOND_ID = '5b0c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d';
    const VLAN_ID = '6c1d2e3f-4051-4b6c-9d7e-8f9a0b1c2d3e';
    const bondEntry = (spec: Record<string, unknown> = {}, ownerModule: string | null = null) => ({
      id: BOND_ID,
      kind: 'bond',
      ownerModule,
      spec: {
        name: 'bond1',
        mode: 'active-backup',
        members: ['dummy0', 'dummy1'],
        miimon: 100,
        primary: 'dummy0',
        lacpRate: null,
        xmitHashPolicy: null,
        mtu: null,
        ...spec,
      },
    });
    const vlanEntry = (spec: Record<string, unknown> = {}) => ({
      id: VLAN_ID,
      kind: 'vlan',
      ownerModule: null,
      spec: { name: 'bond1.10', parent: 'bond1', vlanId: 10, mtu: null, ...spec },
    });

    beforeEach(() => {
      registerNetworkInterfaceOwner('dic-', 'interconnect', 'Interconnect');
      host.detect.mockResolvedValue(parseNetworkHostState(bondHostDetectOutput()));
    });

    afterEach(() => {
      clearNetworkInterfaceOwners();
      entriesRepository.findByIdAndItemId.mockReset();
    });

    it('creates a bond through network.conf with the apply program upgraded first, persisted after confirmation', async () => {
      await expect(
        service.createBond(
          'sub-1',
          'item-1',
          { name: 'bond1', members: ['dummy0', 'dummy1'], primary: 'dummy0' },
          customer,
        ),
      ).resolves.toEqual({ changeId: CHANGE_ID, status: 'applied' });

      const [, change] = host.applyWithConfirmation.mock.calls[0];

      expect(change.files[0].content).toContain('bond bond1 active-backup 100 dummy0 - - - dummy0,dummy1');
      expect(change.apply.split('\n')).toHaveLength(2);
      expect(change.apply).toMatch(
        /decabill-network-apply\.tmp && chmod 700 .*\n\/usr\/local\/sbin\/decabill-network-apply$/,
      );
      expect(change.rollback).toBe('/usr/local/sbin/decabill-network-apply');
      expect(changesRepository.create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'bond.create' }));
      expect(entriesRepository.save).toHaveBeenCalledWith(expect.objectContaining({ kind: 'bond' }));
      expect(auditLog.log).toHaveBeenCalled();
      expect(publisher.publish).toHaveBeenCalled();
    });

    it('does not persist a bond whose change was rolled back', async () => {
      host.applyWithConfirmation.mockResolvedValue({ outcome: 'rolled_back' });

      await service.createBond('sub-1', 'item-1', { name: 'bond1', members: ['dummy0'] }, customer);

      expect(entriesRepository.save).not.toHaveBeenCalled();
    });

    it('refuses the primary interface, enslaved, non-Ethernet and module-owned members', async () => {
      const create = (members: string[], name = 'bond1') =>
        service.createBond('sub-1', 'item-1', { name, members }, customer);

      await expect(create(['bond0'])).rejects.toThrow(
        'Only physical or dummy interfaces can join a bond (bond0 is bond)',
      );
      await expect(create(['eth0'])).rejects.toThrow('eth0 is already a member of bond0');
      await expect(create(['dic-0a1b2c3d'])).rejects.toThrow('Only physical or dummy interfaces');
      await expect(create(['eth9'])).rejects.toThrow('Unknown interface eth9');
      await expect(create(['dummy0'], 'eth2')).rejects.toBeInstanceOf(ConflictException);
      await expect(create(['dummy0'], 'dic-x')).rejects.toThrow(
        'The name dic-x is reserved for interfaces of Interconnect: choose another name',
      );

      // Single-NIC server: the NIC carries the default route.
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput()));
      await expect(create(['eth0'])).rejects.toThrow('eth0 carries the default route (SSH) and cannot join a bond');
      expect(host.applyWithConfirmation).not.toHaveBeenCalled();
    });

    it('refuses members with Decabill addresses, VLANs or another bond', async () => {
      entriesRepository.findByItemId.mockResolvedValue([
        { id: 'a1', kind: 'address', ownerModule: null, spec: { interface: 'dummy0', address: '10.9.0.1/24' } },
        { id: 'v1', kind: 'vlan', ownerModule: null, spec: { name: 'eth2.5', parent: 'eth2', vlanId: 5 } },
        bondEntry({ name: 'bond7', members: ['dummy1'] }),
      ]);

      const create = (members: string[]) => service.createBond('sub-1', 'item-1', { name: 'bond1', members }, customer);

      await expect(create(['dummy0'])).rejects.toThrow(
        'dummy0 has addresses, routes or NAT rules managed by Decabill (address 10.9.0.1/24): remove them first',
      );
      await expect(create(['eth2'])).rejects.toThrow('eth2 carries VLANs (eth2.5)');
      await expect(create(['dummy1'])).rejects.toThrow('dummy1 is already a member of bond7');
    });

    it('updates a Decabill bond (mode change drops mode-specific options) and never system bonds', async () => {
      entriesRepository.findByIdAndItemId.mockImplementation(async () => bondEntry());
      entriesRepository.findByItemId.mockResolvedValue([bondEntry()]);

      await service.updateBond('sub-1', 'item-1', BOND_ID, { mode: '802.3ad', lacpRate: 'fast' }, customer);

      const [, change] = host.applyWithConfirmation.mock.calls[0];

      expect(change.files[0].content).toContain('bond bond1 802.3ad 100 - fast layer2 - dummy0,dummy1');
      expect(entriesRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ spec: expect.objectContaining({ mode: '802.3ad', primary: null }) }),
      );

      // System bonds have no entry: nothing to address.
      entriesRepository.findByIdAndItemId.mockResolvedValue(null);
      await expect(service.updateBond('sub-1', 'item-1', BOND_ID, { miimon: 50 }, customer)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.deleteBond('sub-1', 'item-1', BOND_ID, customer)).rejects.toBeInstanceOf(NotFoundException);

      // Bonds of another module and entries of another kind.
      entriesRepository.findByIdAndItemId.mockResolvedValue(bondEntry({}, 'interconnect'));
      await expect(service.deleteBond('sub-1', 'item-1', BOND_ID, customer)).rejects.toThrow('Managed by Interconnect');
      entriesRepository.findByIdAndItemId.mockResolvedValue(vlanEntry());
      await expect(service.deleteBond('sub-1', 'item-1', VLAN_ID, customer)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses deleting a bond while addresses, routes or VLANs use it, listing them', async () => {
      entriesRepository.findByIdAndItemId.mockResolvedValue(bondEntry());
      entriesRepository.findByItemId.mockResolvedValue([
        bondEntry(),
        vlanEntry(),
        { id: 'a1', kind: 'address', ownerModule: null, spec: { interface: 'bond1', address: '10.1.0.1/24' } },
        {
          id: 'r1',
          kind: 'route',
          ownerModule: 'interconnect',
          spec: { interface: 'bond1', destination: '10.2.0.0/16' },
        },
      ]);

      await expect(service.deleteBond('sub-1', 'item-1', BOND_ID, customer)).rejects.toThrow(
        'bond1 is still in use: remove address 10.1.0.1/24, route 10.2.0.0/16, VLAN bond1.10 first',
      );

      entriesRepository.findByItemId.mockResolvedValue([bondEntry()]);
      await service.deleteBond('sub-1', 'item-1', BOND_ID, customer);
      expect(host.applyWithConfirmation.mock.calls[0][1].files[0].content).not.toContain('bond bond1');
      expect(entriesRepository.deleteById).toHaveBeenCalledWith(BOND_ID);
    });

    it('creates VLANs on the primary interface, system bonds and Layer-2 tunnels of other modules', async () => {
      await service.createVlan('sub-1', 'item-1', { parent: 'bond0', vlanId: 200 }, customer);
      await service.createVlan('sub-1', 'item-1', { parent: 'dic-0a1b2c3d', vlanId: 5, name: 'tenant5' }, customer);

      expect(host.applyWithConfirmation.mock.calls[0][1].files[0].content).toContain('vlan bond0.200 bond0 200 -');
      expect(host.applyWithConfirmation.mock.calls[1][1].files[0].content).toContain('vlan tenant5 dic-0a1b2c3d 5 -');
      expect(entriesRepository.save).toHaveBeenCalledTimes(2);
    });

    it('refuses VLANs on Layer-3 interfaces, bond members, unknown parents and taken ids', async () => {
      const create = (parent: string, vlanId: number) =>
        service.createVlan('sub-1', 'item-1', { parent, vlanId }, customer);

      await expect(create('dic-1111aaaa', 5)).rejects.toThrow(
        'VLAN tagging needs an Ethernet-type interface (dic-1111aaaa is wireguard)',
      );
      await expect(create('eth0', 5)).rejects.toThrow('eth0 is a member of bond0: tag the bond instead');
      await expect(create('bond0.100', 5)).rejects.toThrow('VLANs on VLANs are not supported');
      await expect(create('eth9', 5)).rejects.toThrow('Unknown interface eth9');
      await expect(create('bond0', 100)).rejects.toThrow('VLAN 100 exists on bond0 already');
      await expect(create('dic-0a1b2c3d', 7)).rejects.toThrow('reserved for interfaces of Interconnect');
      await expect(
        service.createVlan('sub-1', 'item-1', { parent: 'bond0', vlanId: 101, name: 'eth2' }, customer),
      ).rejects.toThrow('An interface named eth2 exists already');
      await expect(
        service.createVlan('sub-1', 'item-1', { parent: 'bond0', vlanId: 100, name: 'other' }, customer),
      ).rejects.toThrow('VLAN 100 exists on bond0 already');
    });

    it('updates a VLAN (default name follows the id) and refuses renaming it while in use', async () => {
      entriesRepository.findByIdAndItemId.mockImplementation(async () =>
        vlanEntry({ parent: 'eth2', name: 'eth2.10' }),
      );
      entriesRepository.findByItemId.mockResolvedValue([vlanEntry({ parent: 'eth2', name: 'eth2.10' })]);

      await service.updateVlan('sub-1', 'item-1', VLAN_ID, { vlanId: 11 }, customer);
      expect(host.applyWithConfirmation.mock.calls[0][1].files[0].content).toContain('vlan eth2.11 eth2 11 -');

      entriesRepository.findByItemId.mockResolvedValue([
        vlanEntry({ parent: 'eth2', name: 'eth2.10' }),
        { id: 'a1', kind: 'address', ownerModule: null, spec: { interface: 'eth2.10', address: '10.1.0.1/24' } },
      ]);
      await expect(service.updateVlan('sub-1', 'item-1', VLAN_ID, { vlanId: 12 }, customer)).rejects.toThrow(
        'eth2.10 is still in use: remove address 10.1.0.1/24 first',
      );
      await expect(service.deleteVlan('sub-1', 'item-1', VLAN_ID, customer)).rejects.toThrow('still in use');
      // The MTU can change while it is in use.
      await service.updateVlan('sub-1', 'item-1', VLAN_ID, { mtu: 1400 }, customer);
      expect(host.applyWithConfirmation.mock.calls[1][1].files[0].content).toContain('vlan eth2.10 eth2 10 1400');
    });

    it('follows the customer access rules (read-only add-on, suspension) and lets admins write', async () => {
      subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([
        moduleRow({ NETWORK_CUSTOMER_ACCESS: 'read' }),
      ]);
      await expect(
        service.createBond('sub-1', 'item-1', { name: 'bond1', members: ['dummy0'] }, customer),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.createVlan('sub-1', 'item-1', { parent: 'bond0', vlanId: 5 }, customer),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.createBond('sub-1', 'item-1', { name: 'bond1', members: ['dummy0'] }, admin),
      ).resolves.toEqual({ changeId: CHANGE_ID, status: 'applied' });

      subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([moduleRow()]);
      subscriptionItemsRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'item-1',
        subscriptionId: 'sub-1',
        providerReference: 'srv-1',
        provisioningStatus: 'active',
        suspendedAt: new Date(),
      });
      await expect(service.deleteVlan('sub-1', 'item-1', VLAN_ID, customer)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('refuses addresses on bond members and lists bonds and VLANs in the overview', async () => {
      await expect(
        service.addAddress('sub-1', 'item-1', { interface: 'eth1', address: '10.0.0.5/24' }, customer),
      ).rejects.toThrow('eth1 is a member of bond0: add the address to the bond');

      entriesRepository.findByItemId.mockResolvedValue([vlanEntry({ name: 'tenant9', parent: 'dic-99999999' })]);

      const overview = await service.getOverview('sub-1', 'item-1', customer);

      expect(overview.bonds.map((bond) => [bond.name, bond.origin])).toEqual([['bond0', 'system']]);
      expect(overview.vlans.map((vlan) => [vlan.name, vlan.origin, vlan.status])).toEqual([
        ['bond0.100', 'system', 'present'],
        ['tenant9', 'decabill', 'waiting_parent'],
      ]);
      expect(overview.interfaces.find((iface) => iface.name === 'dummy0')).toMatchObject({
        kind: 'dummy',
        origin: 'system',
      });
    });
  });
});
