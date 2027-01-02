import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { CHANGE_ID, detectOutput } from '../testing/network-detect.testing';
import { admin, createServicesTest, customer, moduleRow } from '../testing/network-services-test.testing';
import { parseNetworkHostState } from '../utils/detect/host-state.utils';

describe('NetworkManagerOwnedChangesService', () => {
  const {
    auditLog,
    changesRepository,
    entries,
    entriesRepository,
    firewall,
    host,
    ownedChanges,
    rulesRepository,
    subscriptionAddons,
    subscriptionItems,
    subscriptions,
    reset,
  } = createServicesTest();

  beforeEach(reset);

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
    await expect(firewall.deleteRule('sub-1', 'item-1', 'owned-1', admin)).rejects.toThrow('Managed by Interconnect');

    entriesRepository.findByIdAndItemId.mockResolvedValue({
      id: 'entry-1',
      kind: 'masquerade',
      spec: { interface: 'eth0', source: '10.200.0.0/24', family: 'ipv4' },
      ownerModule: 'interconnect',
    });
    await expect(entries.removeMasquerade('sub-1', 'item-1', 'entry-1', customer)).rejects.toThrow(
      'Managed by Interconnect',
    );

    entriesRepository.listByItemId.mockResolvedValue([
      { id: 'f1', kind: 'forwarding', spec: { family: 'ipv4' }, ownerModule: 'interconnect' },
    ]);
    await expect(
      entries.setForwarding('sub-1', 'item-1', { family: 'ipv4', enabled: false }, customer),
    ).rejects.toThrow('Managed by Interconnect');
    expect(host.applyWithConfirmation).not.toHaveBeenCalled();
    expect(rulesRepository.deleteById).not.toHaveBeenCalled();
  });

  it('applies an owned change through the commit-confirm pipeline, appending the owner files and commands', async () => {
    const result = await ownedChanges.applyOwnedChange('sub-1', 'item-1', IC, {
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
    await ownedChanges.applyOwnedChange('sub-1', 'item-1', IC, {
      kind: 'interconnect.host.sync',
      files: [{ path: '/etc/decabill/interconnect/psk/dic-0a1b2c3d.key', content: 'secret\n' }],
      apply: '/usr/local/sbin/decabill-interconnect-apply',
      sensitive: true,
    });

    expect(host.applyWithConfirmation.mock.calls[0][1]).toMatchObject({ sensitive: true });
    expect(JSON.stringify(changesRepository.create.mock.calls[0][0])).not.toContain('secret');
  });

  it('skips ownership, customer access and suspension checks, but needs an active item and the tooling', async () => {
    subscriptions.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', userId: 'someone', status: 'active' });
    subscriptionAddons.findActiveBySubscriptionId.mockResolvedValue([moduleRow({ NETWORK_CUSTOMER_ACCESS: 'read' })]);
    subscriptionItems.findByIdAndSubscriptionId.mockResolvedValue({
      id: 'item-1',
      subscriptionId: 'sub-1',
      sshPrivateKey: 'KEY',
      providerReference: 'srv-1',
      provisioningStatus: 'active',
      suspendedAt: new Date(),
      serverInfoSnapshot: { publicIp: '203.0.113.10' },
    });

    await expect(
      ownedChanges.applyOwnedChange('sub-1', 'item-1', IC, { kind: 'interconnect.x', apply: 'true' }),
    ).resolves.toEqual({ changeId: CHANGE_ID, status: 'applied' });

    host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ tooling: 'missing' })));
    await expect(
      ownedChanges.applyOwnedChange('sub-1', 'item-1', IC, { kind: 'interconnect.x', apply: 'true' }),
    ).rejects.toBeInstanceOf(ConflictException);

    subscriptionAddons.findActiveBySubscriptionId.mockResolvedValue([]);
    await expect(
      ownedChanges.applyOwnedChange('sub-1', 'item-1', IC, { kind: 'interconnect.x', apply: 'true' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('validates owner input and refuses rules that would lock SSH out', async () => {
    await expect(
      ownedChanges.applyOwnedChange('sub-1', 'item-1', { module: 'Bad Module', ref: 'x' }, { kind: 'x' }),
    ).rejects.toThrow('Invalid owner module');
    await expect(
      ownedChanges.applyOwnedChange('sub-1', 'item-1', { module: 'network-manager', ref: 'x' }, { kind: 'x' }),
    ).rejects.toThrow('Invalid owner module');
    await expect(
      ownedChanges.applyOwnedChange('sub-1', 'item-1', { module: 'interconnect', ref: 'a b' }, { kind: 'x' }),
    ).rejects.toThrow('Invalid owner reference');
    await expect(ownedChanges.applyOwnedChange('sub-1', 'item-1', IC, { kind: 'X; reboot' })).rejects.toThrow(
      'Invalid change kind',
    );
    await expect(
      ownedChanges.applyOwnedChange('sub-1', 'item-1', IC, {
        kind: 'x',
        files: [{ path: '/etc/decabill/network/firewall.nft', content: '' }],
      }),
    ).rejects.toThrow('Network Manager files');
    await expect(
      ownedChanges.applyOwnedChange('sub-1', 'item-1', IC, {
        kind: 'x',
        addRules: [{ action: 'allow', protocol: 'any', inInterface: 'eth0; reboot' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      ownedChanges.applyOwnedChange('sub-1', 'item-1', IC, {
        kind: 'x',
        addRules: [{ action: 'deny', protocol: 'tcp', port: '22' }],
      }),
    ).rejects.toThrow('protected port');
    expect(host.applyWithConfirmation).not.toHaveBeenCalled();
  });

  it('is idempotent: rows that exist already are a no-op without a change row', async () => {
    rulesRepository.listByItemId.mockResolvedValue([ownedRule()]);

    await expect(
      ownedChanges.applyOwnedChange('sub-1', 'item-1', IC, {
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

    rulesRepository.listByItemId.mockResolvedValue([ownedRule(), ownedRule({ id: 'owned-2', ownerRef: 'member-2' })]);
    await ownedChanges.applyOwnedChange('sub-1', 'item-1', IC, {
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
    rulesRepository.listByItemId.mockResolvedValue([ownedRule(), customerCopy]);
    await ownedChanges.applyOwnedChange('sub-1', 'item-1', IC, { kind: 'x', removeRuleRefs: ['member-1'] }, true);
    expect(rulesRepository.deleteByIds).toHaveBeenLastCalledWith(['owned-1']);

    rulesRepository.listByItemId.mockResolvedValue([ownedRule()]);
    host.applyWithConfirmation.mockClear();
    await ownedChanges.applyOwnedChange('sub-1', 'item-1', IC, { kind: 'x' }, true);
    expect(host.applyWithConfirmation.mock.calls[0][1].apply).toBe(
      'ufw delete allow in on dic-+ from any to any || true',
    );
    expect(auditLog.log).toHaveBeenLastCalledWith(
      expect.objectContaining({ process: 'network_manager.owned_change.remove' }),
    );
  });

  it('lists and deletes owned rows of one service', async () => {
    rulesRepository.listByItemIdAndOwner.mockResolvedValue([ownedRule(), ownedRule({ subscriptionId: 'other' })]);

    const owned = await ownedChanges.listOwnedRows('sub-1', 'item-1', 'interconnect');

    expect(owned.rules).toEqual([
      { id: 'owned-1', ref: 'member-1', backend: 'ufw', spec: expect.objectContaining({ inInterface: 'dic-*' }) },
    ]);

    await ownedChanges.deleteOwnedRows('sub-1', 'item-1', 'interconnect');
    expect(rulesRepository.deleteByItemIdAndOwner).toHaveBeenCalledWith('item-1', 'interconnect');
    expect(entriesRepository.deleteByItemIdAndOwner).toHaveBeenCalledWith('item-1', 'interconnect');
  });
});
