import { TestBed } from '@angular/core/testing';

import { createEditor } from '../../testing/editor.testing';

import { SecurityPolicyStore } from './security-policy.store';

const open = (options: Parameters<typeof createEditor>[0] = {}) => ({
  ...createEditor(options),
  policy: TestBed.inject(SecurityPolicyStore),
});

describe('SecurityPolicyStore', () => {
  it('sets mode and flags, which can also be left open', () => {
    const { policy, config } = open();

    policy.setEgressMode('enforce');
    policy.setEgressBoolean('block_private_networks', 'true');
    policy.setEgressBoolean('log_allowed', 'false');
    expect(config()).toEqual({ egress: { mode: 'enforce', block_private_networks: true, log_allowed: false } });
    expect(policy.egressBooleanSelectValue('block_private_networks')).toBe('true');
    expect(policy.egressBooleanSelectValue('log_allowed')).toBe('false');
    expect(policy.egressBooleanSelectValue('block_ip_literals')).toBe('');
    expect(policy.egressScalarHint('mode')).toMatchObject({ value: 'enforce' });

    policy.setEgressMode('');
    policy.setEgressBoolean('block_private_networks', '');
    expect(config()).toEqual({ egress: { log_allowed: false } });
  });

  it('tries a destination with the draft', () => {
    const { policy } = open({ config: { egress: { mode: 'enforce', deny_hosts: ['bad.example'] } } });

    policy.egressTestInput.set('https://bad.example/x');
    expect(policy.egressTestResult()).toMatchObject({ decision: 'blocked', host: 'bad.example' });
    policy.egressTestInput.set('');
    expect(policy.egressTestResult()).toBeNull();
  });

  it('changes exceptions for the network', () => {
    const { policy, config } = open();

    policy.addEgressNetworkRule();
    policy.updateEgressNetworkDestinations(0, '10.0.0.1, 10.0.0.2');
    policy.updateEgressNetworkDestinations(4, 'x');

    expect(config()).toEqual({
      egress: { network_allow: [{ protocol: 'tcp', ports: '22', destinations: ['10.0.0.1', '10.0.0.2'] }] },
    });
    expect(policy.egressNetworkDestinations(policy.egressNetworkRuleEntries()[0])).toBe('10.0.0.1, 10.0.0.2');
    expect(policy.egressNetworkDestinations({})).toBe('');
  });

  it('changes message filters and keeps a replacement only where it is used', () => {
    const { policy, config } = open();

    policy.addMessageFilterRule();
    policy.updateMessageFilterAction(0, 'replace');
    policy.setMessageFilterEnabled(0, false);
    policy.setMessageFilterEnabled(3, false);
    expect(config()).toMatchObject({ message_filters: [{ action: 'replace', replacement: '', enabled: false }] });

    policy.updateMessageFilterAction(0, 'drop');
    policy.updateMessageFilterAction(3, 'drop');
    expect((config()['message_filters'] as object[])[0]).not.toHaveProperty('replacement');
  });

  it('tries a message with the draft', () => {
    const { policy } = open({
      config: { message_filters: [{ name: 'one', pattern: 'secret', action: 'replace', replacement: '***' }] },
    });

    expect(policy.messageFilterTestResult()).toBeNull();
    policy.messageFilterTestInput.set('a secret');
    expect(policy.messageFilterTestResult()).toMatchObject({ modifiedMessage: 'a ***', matchedRule: { name: 'one' } });
  });

  it('shows what comes from above and changes nothing that is locked', () => {
    const { policy, config } = open({
      layer: 'workspace',
      lockedPaths: ['/egress', '/message_filters'],
      inheritedAdditive: [
        { path: '/egress/deny_hosts', items: ['bad.example', 4] },
        { path: '/egress/network_allow', items: [{ protocol: 'udp' }, 'no'] },
      ],
    });

    policy.setEgressMode('enforce');
    policy.setEgressBoolean('log_allowed', 'true');
    policy.addEgressNetworkRule();
    policy.updateEgressNetworkDestinations(0, 'x');
    policy.addMessageFilterRule();
    policy.updateMessageFilterAction(0, 'drop');
    policy.setMessageFilterEnabled(0, true);

    expect(config()).toEqual({});
    expect(policy.inheritedEgressItems('deny_hosts')).toEqual(['bad.example']);
    expect(policy.inheritedEgressNetworkRules()).toEqual([{ protocol: 'udp' }]);
  });
});
