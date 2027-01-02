import { toEventMessage } from '@decabill/notifications';
import { BILLING_NOTICES, BILLING_NOTIFICATION_EVENTS, checkDecabillRegistrations } from '@forepath/decabill/backend';

import { CONTRIBUTORS } from '../contributors';

const messageOf = (type: string, data: Record<string, unknown>) => toEventMessage(type, data, BILLING_NOTICES[type]);
const resolvedBy = (type: string, data: Record<string, unknown>) => BILLING_NOTICES[type]?.resolves?.(data) ?? null;
const isBillingEvent = (type: string): boolean => (BILLING_NOTIFICATION_EVENTS as readonly string[]).includes(type);
/** Payload keys that must never reach a live notification. */
const FORBIDDEN_PARAM_KEYS = [
  'email',
  'errorMessage',
  'error',
  'message',
  'iban',
  'address',
  'path',
  'paths',
  'output',
  'log',
  'customerReferences',
  'fileName',
];

describe('Decabill in-app notification rules', () => {
  it('only cover catalog events and never whitelist sensitive keys', () => {
    const ofContributors = checkDecabillRegistrations(CONTRIBUTORS).events.flatMap(({ type, notice }) =>
      notice ? [[type, notice] as const] : [],
    );

    expect(ofContributors.length).toBeGreaterThan(10);
    expect(Object.keys(BILLING_NOTICES).filter((type) => !isBillingEvent(type))).toEqual([]);

    for (const [, rule] of [...Object.entries(BILLING_NOTICES), ...ofContributors]) {
      const keys = (rule.params ?? []).map((spec) => (typeof spec === 'string' ? spec : spec[1]));

      for (const forbidden of FORBIDDEN_PARAM_KEYS) {
        expect(keys).not.toContain(forbidden);
      }
    }

    // Module notices are published by the sink (rate limited, with default message), not by the rule catalog.
    expect(BILLING_NOTICES['addon.notice']).toBeUndefined();
    expect(BILLING_NOTIFICATION_EVENTS).toContain('addon.notice');
  });

  it('maps customer events with whitelisted params (renames, drops nested values and error texts)', () => {
    const draft = messageOf('subscription.provision_failed', {
      id: 'sub-1',
      number: 'SUB-1',
      itemId: 'item-1',
      userId: 'u-1',
      errorMessage: 'provider said: token abc',
      customerReferences: [{ key: 'po', value: '1' }],
    });

    expect(draft).toEqual({
      type: 'subscription.provision_failed',
      audience: 'customer',
      severity: 'danger',
      params: { subscriptionId: 'sub-1', subscriptionNumber: 'SUB-1', itemId: 'item-1' },
      resolveKey: 'subscription.provision_failed:sub-1',
    });
  });

  it('derives severities from the payload and skips events without a live notification', () => {
    expect(messageOf('invoice.created', { id: 'i' })).toBeNull();
    expect(messageOf('addon.action_performed', { subscriptionId: 's', action: 'start' })).toBeNull();
    expect(
      messageOf('addon.action_performed', {
        subscriptionId: 's',
        changeId: 'c',
        status: 'failed',
      })?.severity,
    ).toBe('danger');
    expect(messageOf('application.dependency_health_changed', { currentStatus: 'degraded' })?.severity).toBe('danger');
    expect(messageOf('application.dependency_health_changed', { currentStatus: 'healthy' })?.severity).toBe('success');
    expect(messageOf('node_agent.offline', { nodeAgentId: 'n' })?.audience).toBe('staff');
    expect(messageOf('document.party.invited', { userId: 'u' })?.audience).toBe('signer');
  });
});

describe('resolvable problem events', () => {
  it.each([
    [
      'subscription.service.suspended',
      { subscriptionId: 's-1', itemId: 'i-1' },
      'subscription.service.unsuspended',
      { subscriptionId: 's-1', itemId: 'i-1' },
      'subscription.service.suspended:i-1',
    ],
    [
      'subscription.provision_failed',
      { id: 's-1', itemId: 'i-1' },
      'subscription.provisioned',
      { id: 's-1', itemId: 'i-1' },
      'subscription.provision_failed:s-1',
    ],
    [
      'subscription.config_change_failed',
      { id: 's-1', configChangeId: 'c-1' },
      'subscription.config_changed',
      { id: 's-1', configChangeId: 'c-2' },
      'subscription.config_change_failed:s-1',
    ],
    [
      'addon.provision_failed',
      { subscriptionId: 's-1', addonId: 'a-1' },
      'addon.activated',
      { subscriptionId: 's-1', addonId: 'a-1' },
      'addon.provision_failed:s-1:a-1',
    ],
    ['payment.failed', { id: 'inv-1' }, 'payment.succeeded', { id: 'inv-1' }, 'payment.failed:inv-1'],
    [
      'node_agent.offline',
      { nodeAgentId: 'n-1' },
      'node_agent.online',
      { nodeAgentId: 'n-1' },
      'node_agent.offline:n-1',
    ],
  ] as const)('%s carries its key and the matching event resolves it', (problem, data, recovery, recoveryData, key) => {
    expect(messageOf(problem, data)?.resolveKey).toBe(key);
    expect(resolvedBy(problem, data)).toBeNull();

    if (recovery) {
      expect(resolvedBy(recovery, recoveryData)).toBe(key);
      expect(messageOf(recovery, recoveryData)?.resolveKey).toBeUndefined();
    }
  });

  it('never resolves without ids', () => {
    expect(messageOf('payment.failed', { invoiceNumber: 'R-1' })?.resolveKey).toBeUndefined();
    expect(resolvedBy('addon.activated', { subscriptionId: 's-1' })).toBeNull();
    expect(resolvedBy('invoice.created', { id: 'i' })).toBeNull();
  });

  it('reports servers that could not be deleted to staff only, until they are gone', () => {
    const data = { itemId: 'i-1', subscriptionId: 's-1', providerReference: 'srv-1' };
    const failed = messageOf('subscription.service.deletion_failed', data);

    expect(failed?.audience).toBe('staff');
    expect(failed?.severity).toBe('danger');
    expect(messageOf('subscription.service.deletion_resolved', data)?.audience).toBe('staff');
    expect(resolvedBy('subscription.service.deletion_resolved', data)).toBe('subscription.service.deletion_failed:i-1');
  });
});
