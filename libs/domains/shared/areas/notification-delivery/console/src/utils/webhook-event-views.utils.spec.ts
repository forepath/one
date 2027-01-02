import { filterFpcCheckPickerItems } from '@forepath/shared/frontend/ui-components';

import { createEventViews, toEventPickerItem } from './webhook-event-views.utils';

describe('createEventViews', () => {
  const texts = () => ({ 'order.placed': { label: 'Order placed', description: 'A customer orders.' } });
  const view = createEventViews([texts]);

  it('knows the events of the application', () => {
    expect(view('order.placed')).toEqual({
      type: 'order.placed',
      label: 'Order placed',
      description: 'A customer orders.',
    });
  });

  it.each([
    'user.created',
    'user.updated',
    'user.deleted',
    'mcp.settings_updated',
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
  ])('knows the shared event %s', (type) => {
    expect(view(type).description).toBeTruthy();
  });

  it('makes other types readable', () => {
    expect(view('acme.widget_comment.created')).toEqual({
      type: 'acme.widget_comment.created',
      label: 'Acme widget comment created',
      description: null,
    });
    expect(view('constructor').description).toBeNull();
  });

  it('reads the texts late and only once', () => {
    const source = jest.fn(texts);
    const late = createEventViews([source]);

    expect(source).not.toHaveBeenCalled();
    late('a');
    late('b');
    expect(source).toHaveBeenCalledTimes(1);
  });

  it.each(['PLACED', 'customer', 'order.pl'])('is found with %s', (query) => {
    const items = [toEventPickerItem(view('order.placed')), toEventPickerItem(view('invoice.paid'))];

    expect(filterFpcCheckPickerItems(items, query).map(({ id }) => id)).toEqual(['order.placed']);
  });
});
