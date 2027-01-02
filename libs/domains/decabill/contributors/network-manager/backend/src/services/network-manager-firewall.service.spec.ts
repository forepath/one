import type { NetworkFirewallRuleSpec } from '@decabill/network-manager-api';
import { BadRequestException, ConflictException } from '@nestjs/common';

import { CHANGE_ID, detectOutput, RULE_ID } from '../testing/network-detect.testing';
import { createServicesTest, customer, HTTPS } from '../testing/network-services-test.testing';
import { parseNetworkHostState } from '../utils/detect/host-state.utils';

describe('NetworkManagerFirewallService', () => {
  const { auditLog, changesRepository, events, firewall, host, overview, rulesRepository, reset } =
    createServicesTest();

  beforeEach(reset);

  it('adds a rule, persisting it only after the confirmation', async () => {
    await expect(
      firewall.createRule(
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
    expect(events.publish).toHaveBeenCalledWith(
      'firewall_rule.created',
      expect.objectContaining({ itemId: 'item-1' }),
      'user-1',
    );
    expect(events.publish).toHaveBeenCalledWith(
      'network_change.applied',
      { subscriptionId: 'sub-1', itemId: 'item-1', changeId: CHANGE_ID, kind: 'firewall_rule.create' },
      'user-1',
    );
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'network_manager.firewall_rule.create' }),
    );
    expect(host.endChange).toHaveBeenCalledWith('item-1');
  });

  it('never blocks SSH or the node agent', async () => {
    for (const port of ['22', '17443', '1-65535']) {
      await expect(
        firewall.createRule('sub-1', 'item-1', { action: 'deny', protocol: 'tcp', port }, customer),
      ).rejects.toBeInstanceOf(BadRequestException);
    }

    await expect(
      firewall.createRule('sub-1', 'item-1', { action: 'reject', protocol: 'any', source: '10.0.0.0/8' }, customer),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(host.applyWithConfirmation).not.toHaveBeenCalled();
  });

  it('rejects invalid input before touching the host', async () => {
    await expect(
      firewall.createRule(
        'sub-1',
        'item-1',
        { action: 'allow', protocol: 'tcp', port: '443', comment: "x'; reboot; '" },
        customer,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      firewall.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', source: '$(id)' } as never, customer),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(host.detect).not.toHaveBeenCalled();
  });

  describe('while the firewall is off', () => {
    const ufwOff = () => parseNetworkHostState(detectOutput({ fw: 'ufw installed inactive', ufwn: '', ufw: '' }));

    it('stores a ufw rule without rollback timer and records it as applied', async () => {
      host.detect.mockResolvedValue(ufwOff());

      await expect(
        firewall.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer),
      ).resolves.toEqual({ changeId: CHANGE_ID, status: 'applied' });

      expect(host.applyWithConfirmation).not.toHaveBeenCalled();
      expect(host.applyDirect.mock.calls[0][1].apply).toMatch(/^ufw allow proto tcp from any to any port 443 comment/);
      expect(rulesRepository.saveMany).toHaveBeenCalledWith([expect.objectContaining({ backend: 'ufw' })]);
      expect(changesRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'firewall_rule.create',
          details: expect.objectContaining({ inEffect: false }),
        }),
      );
      expect(events.publish).toHaveBeenCalledWith('firewall_rule.created', expect.anything(), 'user-1');
      expect(events.publish).toHaveBeenCalledWith('network_change.applied', expect.anything(), 'user-1');
      expect(auditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({ process: 'network_manager.firewall_rule.create' }),
      );
    });

    it('still refuses rules that would lock SSH or the node agent out once enabled', async () => {
      host.detect.mockResolvedValue(ufwOff());

      await expect(
        firewall.createRule('sub-1', 'item-1', { action: 'deny', protocol: 'tcp', port: '22' }, customer),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(host.applyDirect).not.toHaveBeenCalled();
    });

    it('uses the permanent firewalld configuration when firewalld is not running', async () => {
      host.detect.mockResolvedValue(
        parseNetworkHostState(
          detectOutput({ os: 'rocky 9.5 rhel centos fedora', fw: 'firewalld installed inactive', ufwn: '', ufw: '' }),
        ),
      );

      await firewall.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer);

      expect(host.applyDirect.mock.calls[0][1].apply).toBe(
        `firewall-offline-cmd -q --add-rich-rule='rule port port="443" protocol="tcp" accept'`,
      );
    });

    it('rewrites the Decabill nftables file without loading it', async () => {
      host.detect.mockResolvedValue(
        parseNetworkHostState(detectOutput({ os: 'debian 13', fw: 'nftables installed inactive', ufwn: '', ufw: '' })),
      );

      await firewall.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer);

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
      rulesRepository.listByItemId.mockResolvedValue([
        { id: RULE_ID, backend: 'nftables', spec: { ...HTTPS, portFrom: 80, portTo: 80 }, isProtected: false },
      ]);

      await firewall.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer);

      expect(host.applyDirect.mock.calls[0][1].files[0].content).toContain(`decabill:${RULE_ID}`);
      expect((await overview.getOverview('sub-1', 'item-1', customer)).firewall).toMatchObject({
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

      await firewall.deleteRule('sub-1', 'item-1', RULE_ID, customer);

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
      rulesRepository.listByItemId.mockResolvedValue([
        { id: RULE_ID, backend: 'nftables', spec: HTTPS, isProtected: false },
      ]);

      await firewall.enableFirewall('sub-1', 'item-1', { ports: [{ port: 443, protocol: 'tcp' }] }, customer);

      const [, change] = host.applyWithConfirmation.mock.calls[0];

      expect(change.files[0].content).toContain(`decabill:${RULE_ID}`);
      expect(change.files[0].content).toContain('tcp dport { 22, 17443 } accept');
      // 443 is covered by the stored rule: not added twice.
      expect(rulesRepository.saveMany).toHaveBeenCalledWith([]);
    });
  });

  it('keeps protected rules', async () => {
    rulesRepository.findByIdAndItemId.mockResolvedValue({
      id: RULE_ID,
      backend: 'ufw',
      spec: HTTPS,
      isProtected: true,
    });

    await expect(firewall.deleteRule('sub-1', 'item-1', RULE_ID, customer)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('removes a rule of the active backend on the host', async () => {
    rulesRepository.findByIdAndItemId.mockResolvedValue({
      id: RULE_ID,
      backend: 'ufw',
      spec: HTTPS,
      isProtected: false,
    });

    await firewall.deleteRule('sub-1', 'item-1', RULE_ID, customer);

    const [, change] = host.applyWithConfirmation.mock.calls[0];

    expect(change.apply).toBe('ufw delete allow proto tcp from any to any port 443 || true');
    expect(rulesRepository.deleteById).toHaveBeenCalledWith(RULE_ID);
    expect(events.publish).toHaveBeenCalledWith(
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

    await expect(firewall.deleteRule('sub-1', 'item-1', RULE_ID, customer)).resolves.toEqual({
      changeId: CHANGE_ID,
      status: 'applied',
    });
    expect(host.applyWithConfirmation).not.toHaveBeenCalled();
    expect(rulesRepository.deleteById).toHaveBeenCalledWith(RULE_ID);
  });

  describe('enable / disable', () => {
    it('enables ufw with protected and requested ports', async () => {
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ fw: 'ufw installed inactive', ufwn: '' })));

      await firewall.enableFirewall(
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

      await firewall.enableFirewall('sub-1', 'item-1', { ports: [{ port: 80, protocol: 'tcp' }] }, customer);

      const [, change] = host.applyWithConfirmation.mock.calls[0];

      expect(change.files[0].content).toContain('tcp dport { 22, 17443 } accept');
      expect(change.files[0].content).toMatch(/tcp dport 80 accept comment "decabill:[a-f0-9-]{36}"/);
      expect((rulesRepository.saveMany.mock.calls[0][0] as unknown[]).length).toBe(1);
    });

    it('refuses to enable a second firewall', async () => {
      await expect(firewall.enableFirewall('sub-1', 'item-1', { ports: [] }, customer)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('disables the active firewall', async () => {
      await firewall.disableFirewall('sub-1', 'item-1', customer);

      expect(host.applyWithConfirmation.mock.calls[0][1]).toMatchObject({
        apply: 'ufw --force disable',
        rollback: 'ufw --force enable',
      });
    });
  });

  it('keeps customer interface rules on known interfaces and owned interfaces untouchable', async () => {
    await expect(
      firewall.createRule(
        'sub-1',
        'item-1',
        { action: 'allow', protocol: 'tcp', port: '5432', inInterface: 'eth9' },
        customer,
      ),
    ).rejects.toThrow('Unknown interface');

    await firewall.createRule(
      'sub-1',
      'item-1',
      { action: 'allow', protocol: 'tcp', port: '5432', inInterface: 'enp7s0', source: '10.0.0.0/16' },
      customer,
    );
    expect(host.applyWithConfirmation.mock.calls[0][1].apply).toMatch(
      /^ufw allow in on enp7s0 proto tcp from 10\.0\.0\.0\/16 to any port 5432 comment/,
    );
    await expect(
      firewall.createRule(
        'sub-1',
        'item-1',
        { action: 'allow', protocol: 'any', inInterface: 'dic-*' } as never,
        customer,
      ),
    ).rejects.toThrow('Interface wildcards are not supported');
  });
});
