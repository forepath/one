import '@angular/localize/init';

import {
  filterWebhookEventViews,
  toWebhookEventView,
  toWebhookEventViews,
  type WebhookEventView,
} from './webhook-event-labels';

describe('webhook-event-labels', () => {
  it('resolves known event types to a localized label and description', () => {
    const view = toWebhookEventView('ticket.created');

    expect(view.type).toBe('ticket.created');
    expect(view.known).toBe(true);
    expect(view.label.trim()).not.toBe('');
    expect(view.description?.trim()).toBeTruthy();
  });

  it.each([
    'user.created',
    'user.updated',
    'user.deleted',
    'application.update_available',
    'application.update_check_failed',
    'application.instance_outdated',
    'application.dependency_health_changed',
    'action_center.silence.created',
    'action_center.silence.removed',
    'search.reindex.started',
    'search.reindex.completed',
    'search.reindex.failed',
    'search.document.sync_failed',
  ])('has a label and description for the shared event %s', (type) => {
    const view = toWebhookEventView(type);

    expect(view.known).toBe(true);
    expect(view.description).toBeTruthy();
  });

  it('humanizes unknown event types and has no description', () => {
    expect(toWebhookEventView('acme.widget_comment.created')).toEqual({
      type: 'acme.widget_comment.created',
      label: 'Acme widget comment created',
      description: null,
      known: false,
    });
    expect(toWebhookEventView('constructor').known).toBe(false);
  });

  it('maps several types in order', () => {
    expect(toWebhookEventViews(['acme.one', 'acme.two']).map((view) => view.label)).toEqual(['Acme one', 'Acme two']);
  });

  it('filters by label, description and raw type case-insensitively', () => {
    const views: WebhookEventView[] = [
      { type: 'acme.order.placed', label: 'Order placed', description: 'A customer placed an order', known: true },
      { type: 'acme.order.cancelled', label: 'Order cancelled', description: 'An order was withdrawn', known: true },
      { type: 'acme.invoice.paid', label: 'Acme invoice paid', description: null, known: false },
    ];

    expect(filterWebhookEventViews(views, 'PLACED').map((view) => view.type)).toEqual(['acme.order.placed']);
    expect(filterWebhookEventViews(views, 'withdrawn').map((view) => view.type)).toEqual(['acme.order.cancelled']);
    expect(filterWebhookEventViews(views, 'acme.invoice').map((view) => view.type)).toEqual(['acme.invoice.paid']);
    expect(filterWebhookEventViews(views, '  ')).toEqual(views);
  });

  it('finds a known type by its localized label', () => {
    const view = toWebhookEventView('ticket.created');

    expect(filterWebhookEventViews([view], view.label.toUpperCase())).toEqual([view]);
  });
});
