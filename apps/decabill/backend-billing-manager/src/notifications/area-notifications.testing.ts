import documents, { DOCUMENT_TEXTS } from '@decabill/documents';
import output, { LETTER_MESSAGES } from '@decabill/output';
import {
  BILLING_EMAIL_EVENTS,
  BILLING_EMAIL_ROUTING,
  BILLING_EMAIL_SUBJECTS,
  BILLING_MESSAGES,
  BILLING_NOTICES,
  BILLING_NOTIFICATION_EVENTS,
} from '@forepath/decabill/backend';
import { emailTextPrefix, type EventEmail, type EventNotice } from '@forepath/shared/backend/util-contributors';
import type { EmailSubjectRegistry, EmailTemplateSources } from '@forepath/shared/backend/util-email';
import type { LanguageMessageCatalogs, MessageCatalog } from '@forepath/shared/backend/util-i18n';

/** Areas that were part of the feature library when the outputs were recorded. */
const OUTPUT_EVENTS = output.events ?? [];
const EVENTS = [...OUTPUT_EVENTS, ...(documents.events ?? [])];
const EMAILS = EVENTS.flatMap(({ type, email }) => (email ? [[type, email] as const] : []));
const byTemplate = <T>(read: (email: EventEmail) => T): Record<string, T> =>
  Object.fromEntries(EMAILS.map(([, email]) => [email.template, read(email)]));
const typesOf = (events: typeof OUTPUT_EVENTS): string[] =>
  events.filter(({ webhook }) => webhook).map(({ type }) => type);

/** In the recorded order: letters and jobs came after the dunning notices. */
export const ALL_EVENTS: readonly string[] = [
  ...BILLING_NOTIFICATION_EVENTS.flatMap((type) =>
    type === 'dunning_notice.sent' ? [type, ...typesOf(OUTPUT_EVENTS)] : [type],
  ),
  ...typesOf(documents.events ?? []),
];
export const ALL_EMAIL_EVENTS: readonly string[] = [...BILLING_EMAIL_EVENTS, ...EMAILS.map(([type]) => type)];
export const ALL_NOTICES: Readonly<Partial<Record<string, EventNotice>>> = {
  ...BILLING_NOTICES,
  ...Object.fromEntries(EVENTS.flatMap(({ type, notice }) => (notice ? [[type, notice]] : []))),
};
/** `null` is an email with a fixed recipient. */
export const ALL_EMAIL_ROUTING: Readonly<Record<string, string | null>> = {
  ...BILLING_EMAIL_ROUTING,
  ...Object.fromEntries(EMAILS.map(([type, { routing }]) => [type, routing === 'address' ? null : routing])),
};
export const ALL_TEMPLATES: EmailTemplateSources = byTemplate(({ html, text }) => ({ html, text }));
export const ALL_MESSAGES: MessageCatalog = BILLING_MESSAGES.with(
  ...([
    LETTER_MESSAGES,
    (DOCUMENT_TEXTS as unknown as { catalogs: LanguageMessageCatalogs }).catalogs,
    ...new Set(EMAILS.map(([, { messages }]) => messages)),
  ] as LanguageMessageCatalogs[]),
);
export const ALL_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  ...BILLING_EMAIL_SUBJECTS,
  ...byTemplate(
    ({ template }): EmailSubjectRegistry[string] =>
      (context, translate = ALL_MESSAGES.forLanguage('en')) =>
        translate(`${emailTextPrefix(template)}.subject`, context),
  ),
};

/** The recorded texts have the subjects of these emails under the names from before the move. */
export const recordedKeyOf = (key: string): string =>
  key.replace(
    /^email\.document([A-Z])(\w+)\.subject$/,
    (_, first: string, rest: string) => `documents.email.${first.toLowerCase()}${rest}.subject`,
  );
