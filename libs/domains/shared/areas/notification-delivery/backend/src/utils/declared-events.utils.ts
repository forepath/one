import { emailTextPrefix, type EventDefinition, type EventEmail } from '@forepath/shared/backend/util-contributors';
import type { EmailSubjectRegistry, EmailTemplateSources } from '@forepath/shared/backend/util-email';
import { type LanguageMessageCatalogs, MessageCatalog } from '@forepath/shared/backend/util-i18n';

import type { ResolvedDeliveryOptions } from '../types/notification-delivery-options.types';

const subjectOf =
  (template: string): EmailSubjectRegistry[string] =>
  (context, translate) =>
    translate?.(`${emailTextPrefix(template)}.subject`, context) ?? template;

/** Adds the events of areas and contributors to those of the application: webhooks, emails and their texts. */
export function withDeclaredEvents(
  options: ResolvedDeliveryOptions,
  events: readonly EventDefinition[],
): ResolvedDeliveryOptions {
  if (events.length === 0) return options;

  const emails = events.flatMap(({ type, email }) => (email ? [[type, email] as const] : []));
  const byTemplate = <T>(read: (email: EventEmail) => T): Record<string, T> =>
    Object.fromEntries(emails.map(([, email]) => [email.template, read(email)]));
  const templates: EmailTemplateSources = byTemplate(({ html, text }) => ({ html, text }));
  // Emails may share their texts, and events an email.
  const messages = [...new Set(new Map(emails.map(([, email]) => [email.template, email.messages])).values())];

  return {
    ...options,
    eventCatalog: [...options.eventCatalog, ...events.filter(({ webhook }) => webhook).map(({ type }) => type)],
    email: {
      ...options.email,
      emailEventCatalog: [...options.email.emailEventCatalog, ...emails.map(([type]) => type)],
      subjectRegistry: { ...options.email.subjectRegistry, ...byTemplate(({ template }) => subjectOf(template)) },
      templates: { ...options.email.templates, ...templates },
      messages: (options.email.messages ?? new MessageCatalog({ en: {}, de: {} })).with(
        ...(messages as LanguageMessageCatalogs[]),
      ),
    },
  };
}
