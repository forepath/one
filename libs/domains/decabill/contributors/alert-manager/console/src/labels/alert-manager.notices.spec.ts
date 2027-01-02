import type { DecabillNotificationContext } from '@forepath/decabill/frontend/util-contributor-host';
import type { NotificationFormat, ServerNotificationEvent } from '@forepath/shared/frontend/util-contributor-ui';

import { alertNotices } from './alert-manager.notices';

describe('alertNotices', () => {
  it('describes notifications in the language of the console', () => {
    const serviceLink = jest.fn(() => ({ commands: ['/x'] }));
    const { events } = alertNotices({ serviceLink } as unknown as DecabillNotificationContext);
    const event = {
      params: { ruleName: 'CPU high', ruleNameDe: 'CPU hoch', serviceName: 'web-1', value: 97, unit: 'percent' },
    } as unknown as ServerNotificationEvent;
    const text = (type: string, field: 'title' | 'message', evt = event, locale = 'en') => {
      const value = events?.[type]?.[field];

      return typeof value === 'function' ? value(evt, { locale } as NotificationFormat) : value;
    };

    expect(text('alert.triggered', 'title')).toBe('CPU high');
    expect(text('alert.triggered', 'title', event, 'de')).toBe('CPU hoch');
    expect(text('alert.triggered', 'message')).toBe('Alert on web-1, value 97%.');
    expect(
      text('alert.triggered', 'message', { ...event, params: { serviceName: 'web-1' } } as ServerNotificationEvent),
    ).toBe('Alert on web-1.');
    expect(text('alert.resolved', 'message')).toBe('The alert on web-1 is over.');
    expect(events?.['alert.resolved'].link?.(event)).toEqual({ commands: ['/x'] });
    expect(serviceLink).toHaveBeenCalledWith(event, 'alert-manager');
  });
});
