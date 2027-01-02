import { event } from '@forepath/shared/backend/util-contributors';
import { resolveEmailSubject } from '@forepath/shared/backend/util-email';
import { MessageCatalog } from '@forepath/shared/backend/util-i18n';

import type { ResolvedDeliveryOptions } from '../types/notification-delivery-options.types';

import { withDeclaredEvents } from './declared-events.utils';

class Payload {}

const options = {
  eventCatalog: ['offer.accepted'],
  email: {
    emailEventCatalog: ['offer.accepted'],
    subjectRegistry: {},
    messages: new MessageCatalog({ en: { 'email.hello': 'Hello' }, de: { 'email.hello': 'Hallo' } }),
  },
} as unknown as ResolvedDeliveryOptions;
const FOUND = event('acme_scan.found', {
  payload: Payload,
  scope: 'acme:read',
  webhook: true,
  email: {
    template: 'acme-found',
    routing: 'service',
    html: '<p>{{t "email.acmeFound.title"}}</p>',
    text: '{{{t "email.acmeFound.title"}}}',
    messages: {
      en: { 'email.acmeFound.subject': 'Found on {name}', 'email.acmeFound.title': 'Found' },
      de: { 'email.acmeFound.subject': 'Gefunden auf {name}', 'email.acmeFound.title': 'Gefunden' },
    },
  },
});
const INTERNAL = event('acme_scan.started', { payload: Payload, scope: 'acme:read', webhook: false });

describe('events of areas and contributors', () => {
  const result = withDeclaredEvents(options, [FOUND, INTERNAL]);

  it('changes nothing without events', () => {
    expect(withDeclaredEvents(options, [])).toBe(options);
  });

  it('offers only events for webhooks that want it', () => {
    expect(result.eventCatalog).toEqual(['offer.accepted', 'acme_scan.found']);
  });

  it('adds the email with template, subject and texts', () => {
    expect(result.email?.emailEventCatalog).toEqual(['offer.accepted', 'acme_scan.found']);
    expect(result.email?.templates).toEqual({ 'acme-found': { html: FOUND.email?.html, text: FOUND.email?.text } });
    expect(result.email?.messages?.translate('de', 'email.acmeFound.title')).toBe('Gefunden');
    expect(result.email?.messages?.translate('de', 'email.hello')).toBe('Hallo');

    const translate = jest.fn().mockReturnValue('Found on web');

    expect(resolveEmailSubject(result.email?.subjectRegistry ?? {}, 'acme-found', { name: 'web' }, translate)).toBe(
      'Found on web',
    );
    expect(translate).toHaveBeenCalledWith('email.acmeFound.subject', { name: 'web' });
  });

  it('takes texts that several emails share once', () => {
    const email = FOUND.email as NonNullable<typeof FOUND.email>;
    const again = { ...FOUND, type: 'acme_scan.again', email: { ...email, template: 'acme-again' } };
    const shared = withDeclaredEvents(options, [FOUND, again]);

    expect(Object.keys(shared.email?.templates ?? {})).toEqual(['acme-found', 'acme-again']);
    expect(shared.email?.messages?.translate('en', 'email.acmeFound.title')).toBe('Found');
  });

  it('leaves the texts of the application as they were', () => {
    expect(options.email?.messages?.has?.('email.acmeFound.title')).not.toBe(true);
  });
});
