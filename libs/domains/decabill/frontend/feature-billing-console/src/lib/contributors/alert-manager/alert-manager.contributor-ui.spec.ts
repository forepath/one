import type { CustomerTask } from '@forepath/decabill/frontend/data-access-billing-console';
import type { ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';
import type { NotificationFormat } from '@forepath/shared/frontend/feature-notification-center';

import type { DecabillNotificationContext } from '../../notifications/decabill-notification.types';

import { alertManagerContributorUi } from './alert-manager.contributor-ui';
import { alertNotificationPresenters } from './alert-manager.notifications';
import { alertTaskPresenters } from './alert-manager.tasks';

describe('alertManagerContributorUi', () => {
  it('offers the tab and both pages to customers and admins', () => {
    expect(Object.keys(alertManagerContributorUi.tabComponents ?? {})).toEqual(['alert-manager']);
    expect(Object.keys(alertManagerContributorUi.pages ?? {})).toEqual(['alert-channels', 'alert-presets']);

    for (const pages of Object.values(alertManagerContributorUi.pages ?? {})) {
      expect([pages].flat().map((page) => page?.area)).toEqual(['customer', 'admin']);
    }
  });

  it('describes notifications in the language of the console', () => {
    const presenters = alertNotificationPresenters({
      serviceLink: jest.fn(() => ({ commands: ['/x'] })),
    } as unknown as DecabillNotificationContext);
    const event = {
      params: { ruleName: 'CPU high', ruleNameDe: 'CPU hoch', serviceName: 'web-1', value: 97, unit: 'percent' },
    } as unknown as ServerNotificationEvent;
    const text = (type: string, field: 'title' | 'message', evt = event, locale = 'en') => {
      const value = presenters[type]?.[field];

      return typeof value === 'function' ? value(evt, { locale } as NotificationFormat) : value;
    };

    expect(text('alert.triggered', 'title')).toBe('CPU high');
    expect(text('alert.triggered', 'title', event, 'de')).toBe('CPU hoch');
    expect(text('alert.triggered', 'message')).toBe('Alert on web-1, value 97%.');
    expect(
      text('alert.triggered', 'message', { ...event, params: { serviceName: 'web-1' } } as ServerNotificationEvent),
    ).toBe('Alert on web-1.');
    expect(text('alert.resolved', 'message')).toBe('The alert on web-1 is over.');
  });

  it('words running alerts as tasks of the dashboard', () => {
    const task = {
      type: 'alert-manager.firing',
      params: {
        ruleName: 'CPU high',
        ruleNameDe: 'CPU hoch',
        value: 97,
        unit: 'percent',
        name: 'web-1',
        subscriptionId: 'sub-1',
        serviceItemId: 'item-1',
      },
    } as unknown as CustomerTask;
    const words = alertManagerContributorUi.customerTaskPresenters?.()['alert-manager.firing'];

    expect(words?.title(task)).toBe('Check the alert "CPU high" on web-1');
    expect(alertTaskPresenters('de')['alert-manager.firing'].title(task)).toContain('CPU hoch');
    expect(words?.meta?.(task)).toBe('97%');
    expect(words?.link(task)).toBe('/subscriptions/sub-1/services/item-1/alert-manager');
  });
});
