import '@angular/localize/init';

import type { ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';
import type { NotificationFormat, NotificationPresenter } from '@forepath/shared/frontend/feature-notification-center';

import type { DecabillNotificationContext } from '../../notifications/decabill-notification.types';

import {
  interconnectNoticePresenters,
  interconnectNotificationPresenters,
  interconnectNotificationSources,
} from './interconnect.notifications';

const format: NotificationFormat = {
  locale: 'en-US',
  money: (value, currency) => `${value} ${currency}`,
  date: (value) => String(value),
  dateTime: (value) => String(value),
  number: (value) => String(value),
};

function event(type: string, params: ServerNotificationEvent['params'] = {}): ServerNotificationEvent {
  return { id: 'e', type, severity: 'info', occurredAt: '2026-12-22T00:00:00Z', params, source: 'platform' };
}

function text(value: NotificationPresenter['message'], evt: ServerNotificationEvent): string {
  return typeof value === 'function' ? value(evt, format) : value;
}

describe('interconnect notification presenters', () => {
  let staff = false;
  // Same links as the console context (`createDecabillNotificationContext`).
  const context: DecabillNotificationContext = {
    isStaff: () => staff,
    serviceLink: (evt, tab = 'details') => {
      const subscriptionId = evt.params['subscriptionId'];
      const itemId = evt.params['itemId'];

      return subscriptionId && itemId
        ? {
            commands: [
              staff ? '/administration/subscriptions' : '/subscriptions',
              subscriptionId,
              'services',
              itemId,
              tab,
            ],
          }
        : null;
    },
  };
  const events = interconnectNotificationPresenters(context);
  const notices = interconnectNoticePresenters(context);

  afterEach(() => (staff = false));

  it('presents the peering events of the backend rules and the notices with their recoveries (no duplicates)', () => {
    expect(Object.keys(events).sort()).toEqual(
      ['interconnect_peering.accepted', 'interconnect_peering.requested', 'interconnect_peering.revoked'].sort(),
    );

    for (const code of ['interconnect.join_failed', 'interconnect.link_down', 'interconnect.wireguard_unavailable']) {
      expect(notices[code]).toBeDefined();
      expect(notices[`${code}.resolved`]).toBeDefined();
    }

    expect(interconnectNotificationSources()).toEqual({ interconnect: 'Interconnect' });
  });

  it('renders every text with and without params', () => {
    for (const [type, presenter] of Object.entries({ ...events, ...notices })) {
      for (const params of [{}, { networkId: 'n-1', interfaceName: 'dic-0a1b2c3d' }]) {
        expect(text(presenter.message, event(type, params)).length).toBeGreaterThan(0);
      }
    }

    expect(text(notices['interconnect.link_down'].message, event('x', { interfaceName: 'dic-0a1b2c3d' }))).toBe(
      'The Interconnect link dic-0a1b2c3d of this server is down.',
    );
    expect(text(notices['interconnect.link_down'].message, event('x'))).toBe(
      'An Interconnect link of this server is down.',
    );
  });

  it('links network events to the network of the viewer console', () => {
    const peering = event('interconnect_peering.accepted', { networkId: 'n-1', peeringId: 'p-1' });

    expect(events['interconnect_peering.accepted'].link?.(peering)).toEqual({
      commands: ['/addons', 'networks', 'n-1'],
    });
    expect(events['interconnect_peering.revoked'].link?.(event('x'))).toEqual({ commands: ['/addons', 'networks'] });

    staff = true;
    expect(events['interconnect_peering.accepted'].link?.(peering)).toEqual({
      commands: ['/administration', 'extensions', 'networks', 'n-1'],
    });
  });

  it('links notices to the service tab', () => {
    expect(
      notices['interconnect.join_failed'].link?.(event('addon.notice', { subscriptionId: 's-1', itemId: 'i-1' })),
    ).toEqual({ commands: ['/subscriptions', 's-1', 'services', 'i-1', 'interconnect'] });
    expect(
      notices['interconnect.wireguard_unavailable'].link?.(event('addon.notice', { subscriptionId: 's', itemId: 'i' })),
    ).toEqual({ commands: ['/subscriptions', 's', 'services', 'i', 'interconnect'] });
  });
});
