import '@angular/localize/init';

import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';
import type { NotificationFormat, NotificationPresenter } from '@forepath/shared/frontend/feature-notification-center';

import { collectContributorNotificationPresenters } from '../contributors/contributor-ui.registry';
import type { ContributorUiModule } from '../contributors/contributor-ui.types';
import { FIRST_PARTY_CONTRIBUTOR_UI_MODULES } from '../contributors/first-party-contributor-ui.modules';

import { decabillNotificationPresenters } from './decabill-notification.presenters';
import { createDecabillNotificationContext } from './notification-links.utils';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));

/** Live notices that the areas of the billing manager declare (the backend is the source of truth). */
function backendRuleTypes(): string[] {
  const cwd = join(__dirname, '../../../../../backend/feature-billing-manager/src/lib');

  return globSync(['notifications/*/*-notices.constants.ts', 'contributors/*/notifications/*-notices.constants.ts'], {
    cwd,
  })
    .map((file) => readFileSync(join(cwd, file), 'utf-8'))
    .flatMap((file) => [...file.matchAll(/^ {2}'([a-z_]+(?:\.[a-z_]+)+)': \{/gm)].map(([, type]) => type));
}

/** Types that contributors with a library of their own describe themselves. */
function libraryTypes(): string[] {
  const files = globSync('*/console/src/labels/*.notices.ts', {
    cwd: join(__dirname, '../../../../../contributors'),
  });

  return files.flatMap((file) =>
    [
      ...readFileSync(join(__dirname, '../../../../../contributors', file), 'utf-8').matchAll(
        /^ {6}'([a-z_.]+)': \{/gm,
      ),
    ].map((match) => match[1]),
  );
}

const format: NotificationFormat = {
  locale: 'en-US',
  money: (value, currency) => `${value} ${currency}`,
  date: (value) => String(value),
  dateTime: (value) => String(value),
  number: (value) => String(value),
};

function event(
  type: string,
  params: ServerNotificationEvent['params'] = {},
  extra: Partial<ServerNotificationEvent> = {},
): ServerNotificationEvent {
  return { id: 'e', type, severity: 'info', occurredAt: '2026-12-21T00:00:00Z', params, source: 'platform', ...extra };
}

function text(value: NotificationPresenter['title'], evt: ServerNotificationEvent): string {
  return typeof value === 'function' ? value(evt, format) : value;
}

/** A module with notices of its own, so that the test does not depend on a real add-on. */
const EXAMPLE_MODULE: ContributorUiModule = {
  notificationPresenters: (context) => ({
    'example.failed': {
      title: 'Example failed',
      message: 'The example did not complete.',
      link: (evt) => context.serviceLink(evt, 'example'),
    },
  }),
  noticePresenters: (context) => {
    const link: NotificationPresenter['link'] = (evt) => context.serviceLink(evt, 'example');

    return {
      'example.link_down': {
        title: 'Link down',
        message: (evt) => `The link ${evt.params['interfaceName']} is down.`,
        link,
      },
      'example.link_down.resolved': { title: 'Links up', message: 'All links are up again.', link },
    };
  },
  notificationSources: () => ({ example: 'Example' }),
};

describe('decabillNotificationPresenters', () => {
  let staff = false;
  const set = decabillNotificationPresenters(
    createDecabillNotificationContext(() => staff),
    [...FIRST_PARTY_CONTRIBUTOR_UI_MODULES, EXAMPLE_MODULE],
  );

  afterEach(() => (staff = false));

  it('presents every live notification type of the billing manager plus module notices', () => {
    const types = backendRuleTypes();
    const described = new Set([...Object.keys(set.types), ...libraryTypes()]);

    expect(types.length).toBeGreaterThanOrEqual(40);
    expect(types.filter((type) => !described.has(type))).toEqual([]);
    expect(set.types['addon.notice']).toBeDefined();
  });

  it('links ended services to the subscription lists, as they have no service page', () => {
    const type = 'subscription.service.left_in_customer_cloud';
    const link = () =>
      set.types[type].link?.(event(type, { subscriptionId: 's', itemId: 'i', subscriptionNumber: 'SUB-1' }));

    expect(link()).toEqual({ commands: ['/subscriptions'] });
    staff = true;
    expect(link()).toEqual({ commands: ['/administration/subscriptions'], queryParams: { 'sub-q': 'SUB-1' } });
  });

  it('renders texts for every type without throwing', () => {
    for (const [type, presenter] of Object.entries(set.types)) {
      const evt = event(type, { subscriptionId: 's', itemId: 'i', invoiceNumber: 'R-1', currency: 'EUR' });

      expect(text(presenter.title, evt)).toEqual(expect.any(String));
      expect(text(presenter.message, evt).length).toBeGreaterThan(0);
    }
  });

  it('links service events to the viewer console', () => {
    const evt = event('example.failed', { subscriptionId: 's-1', itemId: 'i-1' });

    expect(set.types['example.failed'].link?.(evt)).toEqual({
      commands: ['/subscriptions', 's-1', 'services', 'i-1', 'example'],
    });
    staff = true;
    expect(set.types['example.failed'].link?.(evt)).toEqual({
      commands: ['/administration/subscriptions', 's-1', 'services', 'i-1', 'example'],
    });
  });

  it('links invoices, documents and operations', () => {
    const invoice = event('payment.failed', { invoiceNumber: 'R-7', totalGross: 10, currency: 'EUR' });

    expect(set.types['payment.failed'].link?.(invoice)).toEqual({ commands: ['/invoices'] });
    expect(set.types['document.party.invited'].link?.(event('document.party.invited', { documentId: 'd-1' }))).toEqual({
      commands: ['/documents', 'd-1'],
    });

    staff = true;
    expect(set.types['payment.failed'].link?.(invoice)).toEqual({
      commands: ['/administration/billing'],
      queryParams: { 'inv-q': 'R-7' },
    });
    expect(set.types['document.party.invited'].link?.(event('document.party.invited', { documentId: 'd-1' }))).toEqual({
      commands: ['/administration/documents', 'd-1', 'sign'],
    });
    expect(set.types['datev_export.failed'].link?.(event('datev_export.failed'))).toEqual({
      commands: ['/administration/datev-exports'],
    });
    expect(
      set.types['node_agent.offline'].link?.(event('node_agent.offline', { subscriptionId: 's', itemId: 'i' })),
    ).toEqual({ commands: ['/administration/subscriptions', 's', 'services', 'i', 'details'] });
  });

  it('dispatches module notices by code and falls back to the default message', () => {
    const presenter = set.types['addon.notice'];
    const known = event(
      'addon.notice',
      {
        moduleKey: 'example',
        code: 'example.link_down',
        interfaceName: 'wg0',
        subscriptionId: 's',
        itemId: 'i',
      },
      { source: 'example' },
    );

    expect(text(presenter.title, known)).toBe('Link down');
    expect(text(presenter.message, known)).toBe('The link wg0 is down.');
    expect(presenter.link?.(known)).toEqual({ commands: ['/subscriptions', 's', 'services', 'i', 'example'] });

    const external = event(
      'addon.notice',
      { moduleKey: 'acme-backup', code: 'acme_backup.failed', subscriptionId: 's', itemId: 'i' },
      { source: 'acme-backup', defaultMessage: { en: 'Backup failed', de: 'Sicherung fehlgeschlagen' } },
    );

    expect(text(presenter.title, external)).toBe('acme-backup');
    expect(text(presenter.message, external)).toBe('Backup failed');
    expect(presenter.link?.(external)).toEqual({ commands: ['/subscriptions', 's', 'services', 'i', 'details'] });
    expect(text(presenter.message, event('addon.notice', { moduleKey: 'x', code: 'x.y' }))).toContain('x.y');
    expect(set.sources?.['example']).toBe('Example');
  });

  it('presents the recovery notices of modules', () => {
    const presenter = set.types['addon.notice'];
    const recovery = (moduleKey: string, code: string) =>
      event(
        'addon.notice',
        { moduleKey, code, subscriptionId: 's', itemId: 'i' },
        { severity: 'success', source: moduleKey },
      );

    expect(text(presenter.message, recovery('example', 'example.link_down.resolved'))).toBe('All links are up again.');
    expect(presenter.link?.(recovery('example', 'example.link_down.resolved'))).toEqual({
      commands: ['/subscriptions', 's', 'services', 'i', 'example'],
    });
  });
});

describe('collectContributorNotificationPresenters', () => {
  it('merges contributor presenters, notices and sources (first module wins)', () => {
    const context = createDecabillNotificationContext(() => false);
    const modules: ContributorUiModule[] = [
      {
        notificationPresenters: () => ({ 'a.b': { title: 'first', message: 'm' } }),
        noticePresenters: () => ({ 'mod.code': { title: 't', message: 'm' } }),
        notificationSources: () => ({ mod: 'Module' }),
      },
      {
        notificationPresenters: () => ({ 'a.b': { title: 'second', message: 'm' } }),
        notificationSources: () => ({ mod: 'Other' }),
      },
      {},
    ];
    const collected = collectContributorNotificationPresenters(modules, context);

    expect(collected.types['a.b'].title).toBe('first');
    expect(Object.keys(collected.notices)).toEqual(['mod.code']);
    expect(collected.sources).toEqual({ mod: 'Module' });
  });
});
