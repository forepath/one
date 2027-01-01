import '@angular/localize/init';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';
import type { NotificationFormat, NotificationPresenter } from '@forepath/shared/frontend/feature-notification-center';

import { collectContributorNotificationPresenters } from '../contributors/contributor-ui.registry';
import type { ContributorUiModule } from '../contributors/contributor-ui.types';

import { createDecabillNotificationContext, decabillNotificationPresenters } from './decabill-notification.presenters';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));

/** Live notification types of the billing manager's rule catalog (the backend is the source of truth). */
function backendRuleTypes(): string[] {
  const file = readFileSync(
    join(
      __dirname,
      '../../../../../backend/feature-billing-manager/src/lib/notifications/billing-in-app-notification.rules.ts',
    ),
    'utf-8',
  );

  return [...file.matchAll(/^ {2}'([a-z_]+(?:\.[a-z_]+)+)': \{/gm)].map((match) => match[1]);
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

describe('decabillNotificationPresenters', () => {
  let staff = false;
  const set = decabillNotificationPresenters(createDecabillNotificationContext(() => staff));

  afterEach(() => (staff = false));

  it('presents every live notification type of the billing manager plus module notices', () => {
    const types = backendRuleTypes();

    expect(types.length).toBeGreaterThanOrEqual(40);
    expect(types.filter((type) => !set.types[type])).toEqual([]);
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

  it('names the package manager of update tasks only when the task has one', () => {
    const completed = set.types['system_update.completed'];
    const failed = set.types['system_update.failed'];

    expect(
      text(completed.message, event('system_update.completed', { action: 'install-tooling', manager: null })),
    ).toBe('The update task finished.');
    expect(text(completed.message, event('system_update.completed', { manager: null, packageCount: 3 }))).toBe(
      'The update task finished for 3 packages.',
    );
    expect(text(completed.message, event('system_update.completed', { manager: 'apt', packageCount: 3 }))).toBe(
      'The update task (apt) finished for 3 packages.',
    );
    expect(text(failed.message, event('system_update.failed', { manager: null }))).toBe('The update task failed.');
    expect(text(failed.message, event('system_update.failed', { manager: 'snap' }))).toBe(
      'The update task (snap) failed.',
    );
  });

  it('links service events to the viewer console', () => {
    const evt = event('antivirus_threat.detected', { subscriptionId: 's-1', itemId: 'i-1', infectedFiles: 2 });

    expect(set.types['antivirus_threat.detected'].link?.(evt)).toEqual({
      commands: ['/subscriptions', 's-1', 'services', 'i-1', 'antivirus'],
    });
    staff = true;
    expect(set.types['antivirus_threat.detected'].link?.(evt)).toEqual({
      commands: ['/administration/subscriptions', 's-1', 'services', 'i-1', 'antivirus'],
    });
    expect(text(set.types['antivirus_threat.detected'].message, evt)).toContain('2');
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
        moduleKey: 'update-manager',
        code: 'update_manager.security_updates_pending',
        count: 3,
        subscriptionId: 's',
        itemId: 'i',
      },
      { source: 'update-manager' },
    );

    expect(text(presenter.title, known)).toBe('Security updates available');
    expect(text(presenter.message, known)).toBe('3 security updates are pending.');
    expect(presenter.link?.(known)).toEqual({ commands: ['/subscriptions', 's', 'services', 'i', 'update-manager'] });

    const external = event(
      'addon.notice',
      { moduleKey: 'acme-backup', code: 'acme_backup.failed', subscriptionId: 's', itemId: 'i' },
      { source: 'acme-backup', defaultMessage: { en: 'Backup failed', de: 'Sicherung fehlgeschlagen' } },
    );

    expect(text(presenter.title, external)).toBe('acme-backup');
    expect(text(presenter.message, external)).toBe('Backup failed');
    expect(presenter.link?.(external)).toEqual({ commands: ['/subscriptions', 's', 'services', 'i', 'details'] });
    expect(text(presenter.message, event('addon.notice', { moduleKey: 'x', code: 'x.y' }))).toContain('x.y');
    expect(set.sources?.['antivirus']).toBe('Antivirus');
  });

  it('presents the recovery notices of the built-in add-ons', () => {
    const presenter = set.types['addon.notice'];
    const recovery = (moduleKey: string, code: string) =>
      event(
        'addon.notice',
        { moduleKey, code, subscriptionId: 's', itemId: 'i' },
        { severity: 'success', source: moduleKey },
      );

    expect(text(presenter.message, recovery('antivirus', 'antivirus.threats.resolved'))).toBe(
      'No open threats remain on this server.',
    );
    expect(text(presenter.title, recovery('antivirus', 'antivirus.daemon_inactive.resolved'))).toBe(
      'Virus scanner running again',
    );
    expect(text(presenter.message, recovery('antivirus', 'antivirus.signatures_outdated.resolved'))).toBe(
      'The virus signatures are up to date again.',
    );
    expect(text(presenter.message, recovery('update-manager', 'update_manager.reboot_required.resolved'))).toBe(
      'The server no longer needs a reboot.',
    );
    expect(presenter.link?.(recovery('update-manager', 'update_manager.security_updates_pending.resolved'))).toEqual({
      commands: ['/subscriptions', 's', 'services', 'i', 'update-manager'],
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
