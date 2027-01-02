import type { NotificationFormat, ServerNotificationEvent } from '@forepath/shared/frontend/util-contributor-ui';

import { providerNotices } from './provider.notices';

describe('providerNotices', () => {
  const presenter = providerNotices().events?.['provider.notice'];
  const read = (part: 'title' | 'message', event: Partial<ServerNotificationEvent>, locale = 'en') => {
    const value = presenter?.[part];

    return typeof value === 'function'
      ? value(event as ServerNotificationEvent, { locale } as NotificationFormat)
      : value;
  };

  it('have the name of the provider and its text in the language of the console', () => {
    const event = {
      source: 'hetzner',
      params: { providerKey: 'hetzner', code: 'hetzner.quota_low', clientId: null },
      defaultMessage: { en: 'Quota low', de: 'Kontingent knapp' },
    };

    expect(read('title', event)).toBe('Hetzner');
    expect(read('message', event)).toBe('Quota low');
    expect(read('message', event, 'de-DE')).toBe('Kontingent knapp');
    expect(read('message', { ...event, defaultMessage: { en: 'Quota low' } }, 'de')).toBe('Quota low');
    expect(presenter?.link?.(event as never)).toBeNull();
  });

  it('show the key and the code of a provider that is not known and sends no text', () => {
    const event = { source: 'acme', params: { code: 'acme.x', clientId: 'c-1' } };

    expect(read('title', event)).toBe('acme');
    expect(read('message', event)).toBe('Notice acme.x');
    expect(presenter?.link?.(event as never)?.commands).toEqual(['/clients', 'c-1']);
  });
});
