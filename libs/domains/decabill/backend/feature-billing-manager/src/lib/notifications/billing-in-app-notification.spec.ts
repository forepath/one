import { ForbiddenException } from '@nestjs/common';

import { BillingInAppAudienceService } from './billing-in-app-audience.service';
import { BillingInAppNotificationRegistrar } from './billing-in-app-notification.registrar';
import {
  BILLING_IN_APP_NOTIFICATION_RULES,
  pickBillingInAppParams,
  resolveBillingInAppNotification,
  resolvedBillingConditionKey,
} from './billing-in-app-notification.rules';
import { BillingNotificationSinkService, validateBillingModuleNotice } from './billing-notification-sink.service';
import { BILLING_NOTIFICATION_EVENTS } from './billing-notification.events';
import { BillingNotificationPublisher } from './billing-notification.publisher';
import { BillingNotificationsGateway } from './billing-notifications.gateway';
import { UserNotificationPreferencesController } from './preferences/user-notification-preferences.controller';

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
    for (const [type, rule] of Object.entries(BILLING_IN_APP_NOTIFICATION_RULES)) {
      expect(BILLING_NOTIFICATION_EVENTS).toContain(type);

      const keys = (rule?.params ?? []).map((spec) => (typeof spec === 'string' ? spec : spec[1]));

      for (const forbidden of FORBIDDEN_PARAM_KEYS) {
        expect(keys).not.toContain(forbidden);
      }
    }

    // Module notices are published by the sink (rate limited, with default message), not by the rule catalog.
    expect(BILLING_IN_APP_NOTIFICATION_RULES['addon.notice']).toBeUndefined();
    expect(BILLING_NOTIFICATION_EVENTS).toContain('addon.notice');
  });

  it('maps customer events with whitelisted params (renames, drops nested values and error texts)', () => {
    const draft = resolveBillingInAppNotification('subscription.provision_failed', {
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

  it('tells in which swarm an application is, and leaves it out for servers', () => {
    const data = {
      installationId: 'i-1',
      subscriptionId: null,
      itemId: null,
      swarmId: 's-1',
      app: 'blog',
      name: 'one',
    };

    for (const event of ['installed', 'updated', 'uninstalled', 'failed', 'taken_down'] as const) {
      expect(resolveBillingInAppNotification(`app_installation.${event}`, data)?.params).toMatchObject({
        swarmId: 's-1',
        installationId: 'i-1',
      });
    }

    const { swarmId: _, ...onServer } = { ...data, subscriptionId: 'sub-1', itemId: 'item-1' };

    expect(resolveBillingInAppNotification('app_installation.failed', onServer)?.params).not.toHaveProperty('swarmId');
  });

  it('derives severities from the payload and skips events without a live notification', () => {
    expect(resolveBillingInAppNotification('invoice.created', { id: 'i' })).toBeNull();
    expect(
      resolveBillingInAppNotification('addon.action_performed', { subscriptionId: 's', action: 'start' }),
    ).toBeNull();
    expect(
      resolveBillingInAppNotification('addon.action_performed', {
        subscriptionId: 's',
        changeId: 'c',
        status: 'failed',
      })?.severity,
    ).toBe('danger');
    expect(
      resolveBillingInAppNotification('application.dependency_health_changed', { currentStatus: 'degraded' })?.severity,
    ).toBe('danger');
    expect(
      resolveBillingInAppNotification('application.dependency_health_changed', { currentStatus: 'healthy' })?.severity,
    ).toBe('success');
    expect(resolveBillingInAppNotification('node_agent.offline', { nodeAgentId: 'n' })?.audience).toBe('staff');
    expect(resolveBillingInAppNotification('document.party.invited', { userId: 'u' })?.audience).toBe('signer');
  });

  it('keeps primitives only', () => {
    expect(
      pickBillingInAppParams({ a: 1, b: 'x', c: true, d: null, e: { nested: 1 }, f: Number.NaN, g: [1] }, [
        'a',
        'b',
        'c',
        'd',
        'e',
        'f',
        'g',
        'missing',
      ]),
    ).toEqual({ a: 1, b: 'x', c: true, d: null });
  });
});

describe('resolvable problem events', () => {
  it.each([
    ['antivirus_threat.detected', { itemId: 'i-1' }, null, {}, 'antivirus_threat:i-1'],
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
    [
      'system_update.failed',
      { itemId: 'i-1', action: 'upgrade' },
      'system_update.completed',
      { itemId: 'i-1', action: 'upgrade' },
      'system_update.failed:i-1:upgrade',
    ],
  ] as const)('%s carries its key and the matching event resolves it', (problem, data, recovery, recoveryData, key) => {
    expect(resolveBillingInAppNotification(problem, data)?.resolveKey).toBe(key);
    expect(resolvedBillingConditionKey(problem, data)).toBeNull();

    if (recovery) {
      expect(resolvedBillingConditionKey(recovery, recoveryData)).toBe(key);
      expect(resolveBillingInAppNotification(recovery, recoveryData)?.resolveKey).toBeUndefined();
    }
  });

  it('never resolves without ids, and a package list refresh does not end a failed update task', () => {
    // Another action (an install) does not end a failed upgrade.
    expect(resolvedBillingConditionKey('system_update.completed', { itemId: 'i-1', action: 'install' })).toBe(
      'system_update.failed:i-1:install',
    );
    expect(resolveBillingInAppNotification('payment.failed', { invoiceNumber: 'R-1' })?.resolveKey).toBeUndefined();
    expect(resolvedBillingConditionKey('addon.activated', { subscriptionId: 's-1' })).toBeNull();
    expect(resolvedBillingConditionKey('system_update.completed', { itemId: 'i-1', action: 'refresh' })).toBeNull();
    expect(resolvedBillingConditionKey('invoice.created', { id: 'i' })).toBeNull();
  });
});

describe('interconnect rules', () => {
  it('announces peerings with ids only', () => {
    expect(
      resolveBillingInAppNotification('interconnect_peering.accepted', {
        peeringId: 'p-1',
        networkId: 'n-1',
        peerNetworkId: 'n-2',
        token: 'secret',
      }),
    ).toEqual({
      type: 'interconnect_peering.accepted',
      audience: 'customer',
      severity: 'info',
      params: { peeringId: 'p-1', networkId: 'n-1', peerNetworkId: 'n-2' },
    });
  });

  it('keeps network, member and link events webhook-only (members and links notify as add-on notices)', () => {
    for (const type of [
      'interconnect_network.created',
      'interconnect_member.joined',
      'interconnect_member.failed',
      'interconnect_member.left',
      'interconnect_link.up',
      'interconnect_link.down',
    ] as const) {
      expect(resolveBillingInAppNotification(type, { networkId: 'n-1', memberId: 'm-1', linkId: 'l-1' })).toBeNull();
      expect(resolvedBillingConditionKey(type, { networkId: 'n-1', memberId: 'm-1', linkId: 'l-1' })).toBeNull();
    }
  });
});

describe('system update rules', () => {
  it('skips IDS / IPS that was put back by itself but reports changes of the customer', () => {
    expect(resolveBillingInAppNotification('network_change.applied', { kind: 'ips.repair', itemId: 'i' })).toBeNull();
    expect(
      resolveBillingInAppNotification('network_change.applied', { kind: 'ips.update', itemId: 'i' }),
    ).toMatchObject({
      severity: 'success',
    });
  });

  it('skips completed refreshes but reports upgrades', () => {
    expect(resolveBillingInAppNotification('system_update.completed', { action: 'refresh', itemId: 'i' })).toBeNull();
    expect(
      resolveBillingInAppNotification('system_update.completed', { action: 'upgrade', itemId: 'i' })?.severity,
    ).toBe('success');
  });
});

describe('BillingInAppNotificationRegistrar', () => {
  function setup() {
    const publisher = new BillingNotificationPublisher({ publishFireAndForget: jest.fn() } as never);
    const relay = {
      publish: jest.fn(),
      // Customer events are rate limited; the spy forwards to `publish` so the assertions cover both paths.
      publishLimited: jest.fn((_key: string, audience: unknown, draft: unknown) => relay.publish(audience, draft)),
      refreshUser: jest.fn(),
      resolve: jest.fn().mockResolvedValue(1),
    };
    const customerProfiles = { findByUserId: jest.fn().mockResolvedValue({ id: 'profile-1' }) };
    const audience = new BillingInAppAudienceService(customerProfiles as never);
    const registrar = new BillingInAppNotificationRegistrar(publisher, relay as never, audience);

    return { publisher, relay, customerProfiles, registrar };
  }

  it('sends customer events to the profile room and staff with customer events', async () => {
    const { relay, registrar } = setup();

    await registrar.relayEvent(
      'antivirus_threat.detected',
      'tenant-a',
      { subscriptionId: 's', itemId: 'i', scanId: 'scan', infectedFiles: 2, paths: ['/etc/x'] },
      'u-1',
    );

    expect(relay.publish).toHaveBeenCalledWith(
      { scopeKey: 'tenant-a', rooms: ['profile:profile-1', 'staff:customer-events'] },
      {
        type: 'antivirus_threat.detected',
        severity: 'danger',
        params: { subscriptionId: 's', itemId: 'i', scanId: 'scan', infectedFiles: 2 },
        source: 'platform',
        resolveKey: 'antivirus_threat:i',
      },
    );
    expect(relay.publishLimited).toHaveBeenCalledWith(
      'tenant-a:u-1:antivirus_threat.detected',
      expect.anything(),
      expect.anything(),
      { events: 10, windowMs: 60_000 },
    );
  });

  it('falls back to the user room without profile and targets staff / signers', async () => {
    const { relay, registrar, customerProfiles } = setup();

    customerProfiles.findByUserId.mockResolvedValueOnce(null);
    await registrar.relayEvent('payment.failed', 'default', { id: 'inv', invoiceNumber: 'R-1' }, 'u-2');
    expect(relay.publish.mock.calls[0][0].rooms).toEqual(['user:u-2', 'staff:customer-events']);

    await registrar.relayEvent('datev_export.failed', 'default', { id: 'x', errorMessage: 'boom' });
    expect(relay.publish.mock.calls[1][0].rooms).toEqual(['staff:admins']);
    expect(relay.publish.mock.calls[1][1].params).toEqual({ exportId: 'x' });

    await registrar.relayEvent('document.party.invited', 'default', { documentId: 'd', userId: 'signer-1' }, 'u-3');
    expect(relay.publish.mock.calls[2][0].rooms).toEqual(['user:signer-1']);

    await registrar.relayEvent('document.party.invited', 'default', { documentId: 'd', userId: null }, 'u-3');
    await registrar.relayEvent('invoice.created', 'default', { id: 'i' }, 'u-3');
    expect(relay.publish).toHaveBeenCalledTimes(3);
  });

  it('reports servers that could not be deleted to staff only, until they are gone', () => {
    const data = { itemId: 'i-1', subscriptionId: 's-1', providerReference: 'srv-1' };
    const failed = resolveBillingInAppNotification('subscription.service.deletion_failed', data);

    expect(failed?.audience).toBe('staff');
    expect(failed?.severity).toBe('danger');
    expect(resolveBillingInAppNotification('subscription.service.deletion_resolved', data)?.audience).toBe('staff');
    expect(resolvedBillingConditionKey('subscription.service.deletion_resolved', data)).toBe(
      'subscription.service.deletion_failed:i-1',
    );
  });

  it('resolves the condition of "back to normal" events and still publishes them', async () => {
    const { relay, registrar } = setup();

    await registrar.relayEvent('node_agent.online', 'tenant-a', { nodeAgentId: 'n-1', hostname: 'h' });

    expect(relay.resolve).toHaveBeenCalledWith('tenant-a', 'node_agent.offline:n-1');
    expect(relay.publish).toHaveBeenCalledWith(
      { scopeKey: 'tenant-a', rooms: ['staff:admins'] },
      expect.objectContaining({ type: 'node_agent.online', severity: 'success' }),
    );
    expect(relay.publish.mock.calls[0][1].resolveKey).toBeUndefined();

    // A completed refresh has no live notification and resolves nothing.
    await registrar.relayEvent('system_update.completed', 'tenant-a', { itemId: 'i-1', action: 'refresh' }, 'u-1');
    expect(relay.resolve).toHaveBeenCalledTimes(1);
    expect(relay.publish).toHaveBeenCalledTimes(1);
  });

  it('refreshes socket rooms on role and profile changes', async () => {
    const { relay, registrar } = setup();

    await registrar.relayEvent('user.updated', 'default', { id: 'u-1', role: 'manager' });
    await registrar.relayEvent('customer_profile.created', 'default', { profileId: 'p', userId: 'u-2' }, 'u-2');

    expect(relay.refreshUser).toHaveBeenNthCalledWith(1, 'default', 'u-1');
    expect(relay.refreshUser).toHaveBeenNthCalledWith(2, 'default', 'u-2');
    expect(relay.publish).not.toHaveBeenCalled();
  });

  it('wires one listener per publisher and passes the client id', async () => {
    const { publisher, relay, registrar } = setup();
    const second = new BillingInAppNotificationRegistrar(publisher, relay as never, {} as never);

    registrar.onModuleInit();
    second.onModuleInit();
    publisher.publish('subscription.service.suspended', { subscriptionId: 's', itemId: 'i', source: 'dunning' }, 'u-1');
    await new Promise((resolve) => setImmediate(resolve));

    expect(relay.publish).toHaveBeenCalledTimes(1);
    expect(relay.publish.mock.calls[0][0].rooms).toEqual(['profile:profile-1', 'staff:customer-events']);

    registrar.onModuleDestroy();
    second.onModuleDestroy();
  });
});

describe('BillingNotificationSinkService', () => {
  function setup(limited = false) {
    const publisher = { publish: jest.fn() };
    const audience = { customerRooms: jest.fn().mockResolvedValue(['profile:p-1', 'staff:customer-events']) };
    const subscriptions = { findById: jest.fn().mockResolvedValue({ id: 'sub-1', userId: 'owner-1' }) };
    const items = {
      findByIdWithRelations: jest
        .fn()
        .mockResolvedValue({ id: 'item-1', subscriptionId: 'sub-1', subscription: { userId: 'owner-1' } }),
      findByIdAndSubscriptionId: jest.fn().mockResolvedValue(null),
    };
    const relay = {
      publishLimited: jest.fn().mockReturnValue(limited ? null : { id: 'evt' }),
      resolve: jest.fn().mockResolvedValue(limited ? 0 : 2),
    };
    const sink = new BillingNotificationSinkService(
      publisher as never,
      audience as never,
      subscriptions as never,
      items as never,
      relay as never,
    );

    return { sink, publisher, audience, relay, items };
  }

  it('validates the namespaced code and the severity', () => {
    expect(
      validateBillingModuleNotice('update-manager', { code: 'update_manager.reboot_required', severity: 'warning' }),
    ).toBeTruthy();
    expect(
      validateBillingModuleNotice('antivirus', { code: 'update_manager.reboot_required', severity: 'warning' }),
    ).toBeNull();
    expect(validateBillingModuleNotice('antivirus', { code: 'antivirus', severity: 'warning' })).toBeNull();
    expect(validateBillingModuleNotice('antivirus', { code: 'antivirus.Bad-Code', severity: 'warning' })).toBeNull();
    expect(validateBillingModuleNotice('antivirus', { code: 'antivirus.x', severity: 'fatal' as never })).toBeNull();
  });

  it('tells observers about raised and resolved conditions, also rate limited ones, and never fails for them', async () => {
    const { sink } = setup(true);
    const seen: string[] = [];
    const code = 'antivirus.daemon_inactive';

    sink.onCondition(async ({ state, moduleKey, message }) => {
      seen.push(`${state}:${moduleKey}${message ? ` ${message.en}` : ''}`);
      throw new Error('observer broken');
    });

    const stop = sink.onCondition(async () => {
      seen.push('second');
    });

    await sink.notify('antivirus', { code, severity: 'warning', itemId: 'item-1', defaultMessage: { en: 'Off' } });
    stop();
    // Not a problem: nothing to follow.
    await sink.notify('antivirus', { code, severity: 'info', itemId: 'item-1' });
    await sink.resolve('antivirus', { code, itemId: 'item-1' });
    await new Promise((resolve) => setImmediate(resolve));

    expect(seen).toEqual(['raised:antivirus Off', 'second', 'resolved:antivirus']);
  });

  it('publishes webhook and live notification to the owner of the item', async () => {
    const { sink, publisher, audience, relay } = setup();

    expect(
      await sink.notify('antivirus', {
        code: 'antivirus.signatures_outdated',
        severity: 'warning',
        itemId: 'item-1',
        params: { count: 3, moduleKey: 'spoofed', nested: { a: 1 } as never },
        defaultMessage: { en: 'Old', de: 'Alt' },
      }),
    ).toBe(true);

    expect(audience.customerRooms).toHaveBeenCalledWith('owner-1');
    expect(relay.publishLimited).toHaveBeenCalledWith(
      // The tenant is part of the rate key: one tenant cannot use up another tenant's budget.
      'default:antivirus:item-1',
      { scopeKey: 'default', rooms: ['profile:p-1', 'staff:customer-events'] },
      {
        type: 'addon.notice',
        severity: 'warning',
        params: {
          count: 3,
          moduleKey: 'antivirus',
          code: 'antivirus.signatures_outdated',
          subscriptionId: 'sub-1',
          itemId: 'item-1',
        },
        source: 'antivirus',
        defaultMessage: { en: 'Old', de: 'Alt' },
        // Problem notices stay current until the module resolves them.
        resolveKey: 'module:antivirus:antivirus.signatures_outdated:item-1',
      },
    );
    expect(publisher.publish).toHaveBeenCalledWith(
      'addon.notice',
      {
        moduleKey: 'antivirus',
        code: 'antivirus.signatures_outdated',
        severity: 'warning',
        subscriptionId: 'sub-1',
        itemId: 'item-1',
        params: { count: 3 },
      },
      'owner-1',
    );
  });

  it('drops invalid, unknown-target and rate-limited notices; notices without target go to admins', async () => {
    const { sink, publisher, relay, items } = setup();

    expect(await sink.notify('antivirus', { code: 'other.x', severity: 'info' })).toBe(false);
    expect(
      await sink.notify('antivirus', { code: 'antivirus.x', severity: 'info', itemId: 'i', subscriptionId: 's' }),
    ).toBe(false);
    expect(items.findByIdAndSubscriptionId).toHaveBeenCalledWith('i', 's');

    expect(await sink.notify('hetzner', { code: 'hetzner.quota_low', severity: 'warning' })).toBe(true);
    expect(relay.publishLimited.mock.calls[0][1].rooms).toEqual(['staff:admins']);
    expect(publisher.publish).toHaveBeenLastCalledWith(
      'addon.notice',
      expect.objectContaining({ moduleKey: 'hetzner', subscriptionId: null, itemId: null }),
      undefined,
    );

    const limited = setup(true);

    expect(await limited.sink.notify('antivirus', { code: 'antivirus.x', severity: 'info', itemId: 'item-1' })).toBe(
      false,
    );
    expect(limited.publisher.publish).not.toHaveBeenCalled();
  });

  it('resolves notices of a code and target with a recovery notice and the webhook', async () => {
    const { sink, publisher, relay } = setup();

    expect(
      await sink.resolve('antivirus', {
        code: 'antivirus.daemon_inactive',
        itemId: 'item-1',
        recovery: { defaultMessage: { en: 'Running again', de: 'Läuft wieder' }, params: { code: 'spoofed', n: 1 } },
      }),
    ).toBe(2);

    expect(relay.resolve).toHaveBeenCalledWith('default', 'module:antivirus:antivirus.daemon_inactive:item-1', {
      audience: { scopeKey: 'default', rooms: ['profile:p-1', 'staff:customer-events'] },
      draft: {
        type: 'addon.notice',
        severity: 'success',
        params: {
          n: 1,
          moduleKey: 'antivirus',
          code: 'antivirus.daemon_inactive.resolved',
          subscriptionId: 'sub-1',
          itemId: 'item-1',
        },
        source: 'antivirus',
        defaultMessage: { en: 'Running again', de: 'Läuft wieder' },
      },
    });
    expect(publisher.publish).toHaveBeenCalledWith(
      'addon.notice_resolved',
      { moduleKey: 'antivirus', code: 'antivirus.daemon_inactive', subscriptionId: 'sub-1', itemId: 'item-1' },
      'owner-1',
    );
  });

  it('sends no webhook when nothing was open and drops foreign codes', async () => {
    const { sink, publisher, relay } = setup(true);

    expect(await sink.resolve('antivirus', { code: 'antivirus.daemon_inactive', itemId: 'item-1' })).toBe(0);
    expect(relay.resolve).toHaveBeenCalledWith(
      'default',
      'module:antivirus:antivirus.daemon_inactive:item-1',
      undefined,
    );
    expect(await sink.resolve('antivirus', { code: 'update_manager.reboot_required' })).toBe(0);
    expect(relay.resolve).toHaveBeenCalledTimes(1);
    expect(publisher.publish).not.toHaveBeenCalled();
  });

  it('resolves core condition keys of a module without webhook', async () => {
    const { sink, publisher, relay } = setup();

    expect(
      await sink.resolveServiceCondition('antivirus', 'antivirus_threat:item-1', {
        itemId: 'item-1',
        recoveryCode: 'antivirus.threats.resolved',
        recovery: { defaultMessage: { en: 'Clear' } },
      }),
    ).toBe(2);
    expect(relay.resolve).toHaveBeenCalledWith(
      'default',
      'antivirus_threat:item-1',
      expect.objectContaining({
        draft: expect.objectContaining({ params: expect.objectContaining({ code: 'antivirus.threats.resolved' }) }),
      }),
    );
    expect(publisher.publish).not.toHaveBeenCalled();
  });

  it('notifies state-change observers with the tenant', () => {
    const { sink } = setup();
    const listener = jest.fn();
    const remove = sink.onStateChange(listener);

    sink.signalStateChange();
    remove();
    sink.signalStateChange();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith('default');
  });

  it('binds module and service in forModule (fire and forget)', async () => {
    const { sink } = setup();
    const notify = jest.spyOn(sink, 'notify');

    sink.forModule('update-manager', { subscriptionId: 'sub-1', itemId: 'item-1' })({
      code: 'update_manager.reboot_required',
      severity: 'warning',
      // A bound target cannot be redirected to another customer's service.
      itemId: 'other-item',
    });

    expect(notify).toHaveBeenCalledWith('update-manager', {
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      code: 'update_manager.reboot_required',
      severity: 'warning',
    });
  });

  it('binds module and service for resolutions, too', () => {
    const { sink } = setup();
    const resolve = jest.spyOn(sink, 'resolve');

    sink.forModule('update-manager', { subscriptionId: 'sub-1', itemId: 'item-1' }).resolve?.({
      code: 'update_manager.reboot_required',
      itemId: 'other-item',
    });

    expect(resolve).toHaveBeenCalledWith('update-manager', {
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      code: 'update_manager.reboot_required',
    });
  });
});

describe('BillingNotificationsGateway', () => {
  function setup(userInfo: unknown, user: unknown, options: { profile?: unknown; customerEvents?: boolean } = {}) {
    const socketAuthService = { validateAndGetUser: jest.fn().mockResolvedValue(userInfo) };
    const usersRepository = { findByIdForTenant: jest.fn().mockResolvedValue(user) };
    const customerProfiles = { findByUserId: jest.fn().mockResolvedValue(options.profile ?? null) };
    const preferences = {
      findForUser: jest.fn().mockResolvedValue({ customerEvents: options.customerEvents ?? true }),
    };
    const gateway = new BillingNotificationsGateway(
      { subscribe: jest.fn() } as never,
      socketAuthService as never,
      usersRepository as never,
      customerProfiles as never,
      preferences as never,
    );
    const socket = {
      handshake: { headers: { authorization: 'Bearer t', 'x-tenant': 'default' }, auth: {} },
      request: { socket: {} },
    };
    const authenticate = () =>
      (gateway as unknown as { authenticate: (s: unknown) => Promise<unknown> }).authenticate(socket) as Promise<{
        viewer: { userId: string; scopeKey: string; rooms: string[] };
        revalidate: () => Promise<unknown>;
      } | null>;

    return { authenticate, socketAuthService, usersRepository, preferences };
  }

  const interactive = { userId: 'u-1', userRole: 'user', isApiKeyAuth: false, amr: ['pwd'] };

  it('accepts customers with their profile room', async () => {
    const { authenticate, socketAuthService } = setup(
      interactive,
      { id: 'u-1', role: 'user', lockedAt: null },
      { profile: { id: 'p-1' } },
    );

    expect((await authenticate())?.viewer).toEqual({ userId: 'u-1', scopeKey: 'default', rooms: ['profile:p-1'] });
    expect(socketAuthService.validateAndGetUser).toHaveBeenCalledWith('Bearer t', 'default', { transportSocket: {} });
  });

  it('gives staff the admin room and the customer events room per preference', async () => {
    const withPreference = setup(interactive, { id: 'u-1', role: 'manager', lockedAt: null });

    expect((await withPreference.authenticate())?.viewer.rooms).toEqual(['staff:admins', 'staff:customer-events']);

    const without = setup(interactive, { id: 'u-1', role: 'admin', lockedAt: null }, { customerEvents: false });
    const result = await without.authenticate();

    expect(result?.viewer.rooms).toEqual(['staff:admins']);

    // Re-validation follows the preference and the current role.
    without.preferences.findForUser.mockResolvedValueOnce({ customerEvents: true });
    expect(await result?.revalidate()).toEqual({
      userId: 'u-1',
      scopeKey: 'default',
      rooms: ['staff:admins', 'staff:customer-events'],
    });
    without.usersRepository.findByIdForTenant.mockResolvedValueOnce({ id: 'u-1', role: 'user', lockedAt: null });
    expect(await result?.revalidate()).toEqual({ userId: 'u-1', scopeKey: 'default', rooms: [] });
    without.usersRepository.findByIdForTenant.mockResolvedValueOnce({ id: 'u-1', role: 'admin', lockedAt: new Date() });
    expect(await result?.revalidate()).toBeNull();
  });

  it.each([
    ['invalid tokens', null, { role: 'user', lockedAt: null }],
    ['the static credential', { isApiKeyAuth: true }, { role: 'admin', lockedAt: null }],
    ['personal access tokens', { ...interactive, amr: ['pat'] }, { role: 'admin', lockedAt: null }],
    ['locked users', interactive, { role: 'user', lockedAt: new Date() }],
    ['users of another tenant', interactive, null],
  ])('rejects %s', async (_label, userInfo, user) => {
    expect(await setup(userInfo, user).authenticate()).toBeNull();
  });
});

describe('UserNotificationPreferencesController', () => {
  function setup() {
    const preferences = {
      findForUser: jest.fn().mockResolvedValue({ customerEvents: true }),
      save: jest.fn().mockResolvedValue({ customerEvents: false }),
    };
    const relay = { refreshUser: jest.fn() };
    const controller = new UserNotificationPreferencesController(preferences as never, relay as never);

    return { controller, preferences, relay };
  }

  const req = { user: { id: 'u-1', roles: ['admin'] } } as never;

  it('reads and updates the own preferences and refreshes the sockets', async () => {
    const { controller, preferences, relay } = setup();

    expect(await controller.get(req)).toEqual({ customerEvents: true });
    expect(await controller.update({ customerEvents: false }, req)).toEqual({ customerEvents: false });
    expect(preferences.save).toHaveBeenCalledWith('u-1', { customerEvents: false });
    expect(relay.refreshUser).toHaveBeenCalledWith('default', 'u-1');
  });

  it('rejects the static credential', async () => {
    const { controller } = setup();

    await expect(controller.get({ apiKeyAuthenticated: true } as never)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
