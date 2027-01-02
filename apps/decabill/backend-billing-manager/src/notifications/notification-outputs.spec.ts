import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { DocumentsEmailsService, DocumentsEventsService } from '@decabill/documents';
import { CustomerEmailsService, NotificationPublisherService, toEventMessage } from '@decabill/notifications';
import { NOTIFICATION_ROUTING_SENSITIVE_GROUPS } from '@decabill/notifications-api';
import { OutputEventsService } from '@decabill/output';
import { customerReferenceEntries } from '@decabill/profiles-api';
import {
  AccountingEventsService,
  CatalogEventsService,
  CloudAccountsEmailsService,
  CloudAccountsEventsService,
  CostCentersEventsService,
  DnsEmailsService,
  DnsEventsService,
  DunningEmailsService,
  DunningEventsService,
  InventoryEventsService,
  InvoicesEmailsService,
  InvoicesEventsService,
  MeteringEventsService,
  OffersEmailsService,
  OffersEventsService,
  OutputLanguagesService,
  PaymentsEmailsService,
  PaymentsEventsService,
  PlatformEventsService,
  ProjectsEventsService,
  PromotionsEventsService,
  PurchasingEventsService,
  RecipientDirectoryService,
  resolveBillingEmailTemplateRoots,
  ScriptsEventsService,
  ServersEventsService,
  ShippingEmailsService,
  ShippingEventsService,
  ShopEventsService,
  SubscriptionsEmailsService,
  SubscriptionsEventsService,
  VehiclesEventsService,
} from '@forepath/decabill/backend';
import { runWithTenantId } from '@forepath/shared/backend';
import { EmailTemplateRendererService, resolveEmailSubject } from '@forepath/shared/backend/util-email';
import { Logger } from '@nestjs/common';

import {
  ALL_EMAIL_EVENTS,
  ALL_EMAIL_ROUTING,
  ALL_EMAIL_SUBJECTS,
  ALL_EVENTS,
  ALL_MESSAGES,
  ALL_NOTICES,
  ALL_TEMPLATES,
  recordedKeyOf,
} from './area-notifications.testing';
import { LANGUAGES } from './customer-emails.testing';
import { example, hashOf, revive } from './notification-outputs.testing';

/**
 * What goes out for every event: payload, message in the consoles, recipients, subject and text of the email. The
 * recorded hashes only change when a change is wanted: run with UPDATE_NOTIFICATION_OUTPUTS=1 to record it.
 */
const RECORDED = join(__dirname, 'notification-outputs.testing.json');
const CASES = join(__dirname, 'notification-cases.testing.json');

type Case = [method: string, args: unknown[]];
type Methods = Record<string, (...args: unknown[]) => unknown>;

const route = (group: string) => ({ email: `${group}@example.com`, cc: [`${group}-cc@example.com`] });
/** Answers like the area for profiles: the reference of an order counts before the one of a contract. */
const findRoute = (document: object): object | null =>
  customerReferenceEntries(document)
    .filter(({ value }) => /^invoice-customer(Order|Contract)Reference$/.test(value))
    .map(({ kind }) => route(kind))[0] ?? null;
const PROFILES: Record<string, { profile: object | null; account: string | null; reference: boolean }> = {
  routed: {
    profile: {
      id: 'profile-1',
      firstName: 'Ada',
      email: 'ada@example.com',
      language: 'de',
      notificationRouting: Object.fromEntries(
        ['invoicing', 'payments', 'sales', 'contracts', 'service', 'documents'].map((group) => [group, route(group)]),
      ),
    },
    account: 'login@example.com',
    reference: true,
  },
  plain: {
    profile: { id: 'profile-1', firstName: ' ', email: 'ada@example.com', language: null, notificationRouting: null },
    account: 'login@example.com',
    reference: false,
  },
  account: { profile: null, account: 'login@example.com', reference: false },
  unknown: { profile: null, account: null, reference: false },
};
const cases = JSON.parse(readFileSync(CASES, 'utf8')) as { events: Case[]; emails: Case[] };
const recorded = existsSync(RECORDED) ? (JSON.parse(readFileSync(RECORDED, 'utf8')) as Record<string, string>) : {};
const found: Record<string, string> = {};
const keyOf = (kind: string, [method, args]: Case): string =>
  `${kind} ${method}${typeof args[0] === 'string' && args[0].includes('.') ? ` ${args[0]}` : ''}`;
const sorted = (value: Record<string, unknown>): object =>
  Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
/** Events whose email went to the address of a reference. */
const byReference = new Set<string>();
/** All outputs with the same key count as one. */
const raw: Record<string, unknown[]> = {};
const record = (key: string, value: unknown): void => {
  (raw[key] ??= []).push(value);
  found[key] = hashOf(raw[key]);
};
const EVENT_SERVICES = [
  AccountingEventsService,
  CatalogEventsService,
  CloudAccountsEventsService,
  CostCentersEventsService,
  DnsEventsService,
  DunningEventsService,
  InventoryEventsService,
  InvoicesEventsService,
  MeteringEventsService,
  OffersEventsService,
  OutputEventsService,
  PaymentsEventsService,
  PlatformEventsService,
  ProjectsEventsService,
  PromotionsEventsService,
  PurchasingEventsService,
  ScriptsEventsService,
  ServersEventsService,
  ShippingEventsService,
  ShopEventsService,
  SubscriptionsEventsService,
  VehiclesEventsService,
];
const EMAIL_SERVICES = [
  CloudAccountsEmailsService,
  DnsEmailsService,
  DocumentsEmailsService,
  DunningEmailsService,
  InvoicesEmailsService,
  OffersEmailsService,
  PaymentsEmailsService,
  ShippingEmailsService,
  SubscriptionsEmailsService,
];
const eventServices = (dispatcher: object): Methods[] => {
  const events = new NotificationPublisherService(dispatcher as never);

  return [
    ...EVENT_SERVICES.map((Service) => new Service(events)),
    new DocumentsEventsService(events, { changed: () => undefined } as never),
  ] as unknown as Methods[];
};
const emailServices = (dispatcher: object, profile: object | null, account: string | null, reference: boolean) => {
  const directory = new RecipientDirectoryService(
    { findByUserId: async () => profile } as never,
    { findByIdForTenant: async () => (account ? { email: account } : null) } as never,
    { findRoute: async (_userId: string, document: object) => (reference ? findRoute(document) : null) } as never,
  );
  const languages = new OutputLanguagesService(LANGUAGES);
  const emails = new CustomerEmailsService(dispatcher as never, directory, languages);

  return EMAIL_SERVICES.map((Service) => new Service(emails) as unknown as Methods);
};
const call = (services: Methods[], [method, args]: Case): unknown => {
  // Two areas have an email with this name: one for accounts at cloud providers, one for DNS accounts.
  const service = services.find(
    (candidate) =>
      typeof candidate[method] === 'function' &&
      (method !== 'publishCustomerAccountLock' ||
        candidate instanceof DnsEmailsService === String(args[0]).startsWith('customer_dns')),
  );

  if (!service) throw new Error(`No service has ${method}`);

  return service[method](...(args.map(revive) as unknown[]));
};
const messageOf = (error: unknown): string => `throws ${(error as Error).constructor.name}`;

describe('outputs of the notifications', () => {
  beforeAll(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.useFakeTimers({ now: new Date('2026-08-01T08:00:00.000Z'), doNotFake: ['nextTick', 'setImmediate'] });
  });

  afterAll(() => {
    jest.useRealTimers();

    if (process.env.GUARD_RAW) writeFileSync(process.env.GUARD_RAW, JSON.stringify(raw, null, 1));

    if (process.env.UPDATE_NOTIFICATION_OUTPUTS) writeFileSync(RECORDED, `${JSON.stringify(found, null, 1)}\n`);
  });

  it('sends the same events', () => {
    cases.events.forEach((entry) => {
      const sent: unknown[] = [];
      let result: unknown;

      runWithTenantId('tenant-1', () => {
        try {
          result = call(eventServices({ publish: (input: unknown) => sent.push(input) }), entry);
        } catch (error) {
          result = messageOf(error);
        }
      });
      record(keyOf('event', entry), [result ?? null, sent]);
    });
  });

  it.each(Object.keys(PROFILES))('sends the same emails to a customer that is %s', async (name) => {
    const { profile, account, reference } = PROFILES[name];
    const renderer = new EmailTemplateRendererService();
    const roots = resolveBillingEmailTemplateRoots();

    for (const entry of cases.emails) {
      const sent: Array<{
        to: string;
        eventType: string;
        templateKey: string;
        templateContext: Record<string, unknown>;
        language: 'en' | 'de';
      }> = [];
      const dispatcher = { publish: async (input: never) => void sent.push(input) };
      const result = await runWithTenantId('tenant-1', async () => {
        try {
          return (await call(emailServices(dispatcher, profile, account, reference), entry)) ?? null;
        } catch (error) {
          return messageOf(error);
        }
      });

      sent.filter(({ to }) => to === 'order@example.com').forEach(({ eventType }) => byReference.add(eventType));

      const rendered = sent.map(({ templateKey, templateContext, language }) => ({
        subject: resolveEmailSubject(
          ALL_EMAIL_SUBJECTS,
          templateKey,
          templateContext,
          ALL_MESSAGES.forLanguage(language),
        ),
        ...renderer.render(roots, templateKey, templateContext, {
          messages: ALL_MESSAGES,
          templates: ALL_TEMPLATES,
          language,
        }),
      }));

      record(keyOf('email', entry), [name, result, sent.map((email) => sorted(email)), rendered]);
    }
  });

  it('shows the same messages in the consoles', () => {
    const fields = [
      ...new Set(
        Object.values(ALL_NOTICES).flatMap(({ params }) =>
          params.map((param) => (typeof param === 'string' ? param : param[1])),
        ),
      ),
    ].sort();
    const data = Object.fromEntries(fields.map((field) => [field, `${field}-1`]));
    const variants: Record<string, unknown>[] = [
      { ...data, id: 'id-1', addonId: 'addon-1', severity: 'warning' },
      { id: 'id-1', totalGross: 12, nested: { a: 1 } },
      ...['healthy', 'degraded', 'unknown', 'not_applicable'].map((currentStatus) => ({ currentStatus })),
      { status: 'failed', moduleKey: 'm' },
      { noticeCode: 'code', alertId: 'a', severity: 'danger' },
      { reason: 'recovered', alertId: 'a', severity: 'danger' },
      {},
    ];

    for (const type of ALL_EVENTS) {
      found[`notice ${type}`] = hashOf(
        variants.map((variant) => [
          toEventMessage(type, variant, ALL_NOTICES[type]),
          ALL_NOTICES[type]?.resolves?.(variant) ?? null,
        ]),
      );
    }
  });

  it('has the same catalogs, subjects, texts and templates', () => {
    const roots = resolveBillingEmailTemplateRoots();
    const find = (file: string): string =>
      readFileSync(join(roots.find((root) => existsSync(join(root, file))) as string, file), 'utf8');
    const routed = Object.entries(ALL_EMAIL_ROUTING).filter(([, group]) => group !== null);
    const fixed = Object.keys(ALL_EMAIL_ROUTING).filter((type) => ALL_EMAIL_ROUTING[type] === null);

    found['catalog events'] = hashOf(ALL_EVENTS);
    found['catalog emails'] = hashOf(ALL_EMAIL_EVENTS);
    found['routing'] = hashOf(routed.sort());
    found['routing never'] = hashOf(fixed.sort());
    found['routing references'] = hashOf([...byReference].sort());
    found['routing sensitive'] = hashOf([...NOTIFICATION_ROUTING_SENSITIVE_GROUPS].sort());

    for (const key of Object.keys(ALL_EMAIL_SUBJECTS).sort()) {
      const contexts = [
        example('full') as Record<string, unknown>,
        {},
        ...[
          'activated',
          'failed',
          'renewalFailed',
          'expiring',
          'expired',
          'verificationRequired',
          'transferOut',
          'ended',
          'billInAdvance',
        ].map((flag) => ({ [flag]: true, domainName: 'example.com', planName: 'Plan' })),
      ];

      found[`subject ${key}`] = hashOf(
        contexts.flatMap((context) => [
          resolveEmailSubject(ALL_EMAIL_SUBJECTS, key, context),
          resolveEmailSubject(ALL_EMAIL_SUBJECTS, key, context, ALL_MESSAGES.forLanguage('en')),
          resolveEmailSubject(ALL_EMAIL_SUBJECTS, key, context, ALL_MESSAGES.forLanguage('de')),
        ]),
      );
      found[`template ${key}`] = hashOf([
        ALL_TEMPLATES[key]?.html ?? find(`${key}.template.html`),
        ALL_TEMPLATES[key]?.text ?? find(`${key}.template.txt`),
      ]);
    }

    found['layout'] = hashOf(find('email-layout.partial.html'));
    found['texts'] = hashOf(
      Object.entries((ALL_MESSAGES as unknown as { catalogs: Record<string, object> }).catalogs).map(
        ([language, texts]) => [
          language,
          Object.entries(texts)
            .map(([key, text]) => [recordedKeyOf(key), text])
            .sort(([a], [b]) => (a < b ? -1 : 1)),
        ],
      ),
    );
  });

  it('matches what was recorded', () => {
    expect(found).toEqual(process.env.UPDATE_NOTIFICATION_OUTPUTS ? found : recorded);
  });
});
