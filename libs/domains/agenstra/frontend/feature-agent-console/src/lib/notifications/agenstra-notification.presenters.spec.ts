import '@angular/localize/init';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';
import type { NotificationFormat, NotificationPresenter } from '@forepath/shared/frontend/feature-notification-center';

import { agenstraNotificationPresenters } from './agenstra-notification.presenters';

/** Event types of the controller's in-app rule catalog. */
function backendTypes(): string[] {
  const file = join(
    __dirname,
    '../../../../../backend/feature-agent-controller/src/lib/notifications/agenstra-in-app-notification.rules.ts',
  );
  const source = readFileSync(file, 'utf-8');
  const catalog = source.split('AGENSTRA_IN_APP_NOTIFICATION_RULES:')[1]?.split('\n};')[0] ?? '';

  return [...catalog.matchAll(/^ {2}'([a-z_]+\.[a-z_.]+)':/gm)].map((match) => match[1]);
}

const format = (locale = 'en'): NotificationFormat => ({
  locale,
  money: String,
  date: String,
  dateTime: String,
  number: String,
});

function event(type: string, params: ServerNotificationEvent['params'], extra: Partial<ServerNotificationEvent> = {}) {
  return {
    id: 'e-1',
    type,
    severity: 'info',
    occurredAt: '2026-12-21T10:00:00.000Z',
    params,
    source: 'platform',
    ...extra,
  } as ServerNotificationEvent;
}

function text(value: NotificationPresenter['title'], e: ServerNotificationEvent, locale = 'en'): string {
  return typeof value === 'function' ? value(e, format(locale)) : value;
}

describe('agenstraNotificationPresenters', () => {
  const set = agenstraNotificationPresenters();

  it('presents every event type of the controller rules plus provider notices', () => {
    const types = backendTypes();

    expect(types.length).toBeGreaterThan(15);
    expect(types.filter((type) => !set.types[type])).toEqual([]);
    expect(Object.keys(set.types).filter((type) => type !== 'provider.notice' && !types.includes(type))).toEqual([]);
    expect(set.types['provider.notice']).toBeDefined();
  });

  it('renders the workspace name and links plans to the environment chat', () => {
    const presenter = set.types['chat_plan.failed'];
    const e = event('chat_plan.failed', { clientId: 'c-1', agentId: 'a-1', clientName: 'Shop' });

    expect(text(presenter.message, e)).toBe('Your plan could not be completed in Shop.');
    expect(presenter.link?.(e)).toEqual({ commands: ['/clients', 'c-1', 'agents', 'a-1'], queryParams: undefined });
    expect(text(presenter.message, event('chat_plan.failed', {}))).toBe('Your plan could not be completed.');
  });

  it('titles deployment runs by conclusion and links to the pipelines of the workspace', () => {
    const presenter = set.types['deployment_run.completed'];
    const failed = event('deployment_run.completed', {
      clientId: 'c-1',
      workflowName: 'Deploy',
      conclusion: 'failure',
    });

    expect(text(presenter.title, failed)).toBe('Pipeline run failed');
    expect(text(presenter.message, failed)).toBe('Deploy finished (failure).');
    expect(presenter.link?.(failed)?.commands).toEqual(['/pipelines', 'c-1']);
    expect(text(presenter.title, event('deployment_run.completed', { conclusion: 'success' }))).toBe(
      'Pipeline run succeeded',
    );
  });

  it('opens the ticket of an automation run', () => {
    const e = event('ticket_automation_run.completed', { clientId: 'c-1', ticketId: 't-1', status: 'escalated' });

    expect(text(set.types['ticket_automation_run.completed'].title, e)).toBe('Ticket automation needs attention');
    expect(set.types['ticket_automation_run.completed'].link?.(e)).toEqual({
      commands: ['/tickets', 'c-1'],
      queryParams: { openTicketId: 't-1' },
    });
  });

  it('shows provider notices with the provider name and the default message in the console locale', () => {
    const presenter = set.types['provider.notice'];
    const e = event(
      'provider.notice',
      { providerKey: 'hetzner', code: 'hetzner.quota_low', clientId: null },
      { source: 'hetzner', defaultMessage: { en: 'Quota low', de: 'Kontingent knapp' } },
    );

    expect(text(presenter.title, e)).toBe('Hetzner Cloud');
    expect(text(presenter.message, e)).toBe('Quota low');
    expect(text(presenter.message, e, 'de-DE')).toBe('Kontingent knapp');
    expect(presenter.link?.(e)).toBeNull();

    const external = event(
      'provider.notice',
      { providerKey: 'acme', code: 'acme.x', clientId: 'c-1' },
      { source: 'acme' },
    );

    expect(text(presenter.title, external)).toBe('acme');
    expect(text(presenter.message, external)).toBe('Notice acme.x');
    expect(presenter.link?.(external)?.commands).toEqual(['/clients', 'c-1']);
  });

  it('presents the recoveries of isolation and egress policy problems', () => {
    const available = event('isolation.microvm_available', { clientId: 'c-1', clientName: 'Shop', level: 'microvm' });

    expect(text(set.types['isolation.microvm_available'].title, available)).toBe('Isolation available again');
    expect(text(set.types['isolation.microvm_available'].message, available)).toBe(
      'The microvm isolation is available again on the host of Shop.',
    );
    expect(set.types['isolation.microvm_available'].link?.(available)?.commands).toEqual(['/clients', 'c-1']);

    const applied = event('egress.policy_applied', { clientId: 'c-1', agentId: 'a-1', clientName: 'Shop' });

    expect(text(set.types['egress.policy_applied'].message, applied)).toBe(
      'The egress policy was applied to the environment in Shop again.',
    );
    expect(set.types['egress.policy_applied'].link?.(applied)?.commands).toEqual(['/clients', 'c-1', 'agents', 'a-1']);
  });
});
