import { SEARCH_EVENTS } from '../events/search.events';

import { SearchNoticesService } from './search-notices.service';

describe('SearchNoticesService', () => {
  const publish = jest.fn();
  const notices = new SearchNoticesService({ publish } as never);
  const now = '2026-05-01T10:00:00.000Z';

  beforeEach(() => jest.useFakeTimers().setSystemTime(new Date(now)));
  afterEach(() => jest.useRealTimers());

  it('tells webhooks what happens to the index', () => {
    notices.reindexStarted('t-1', ['invoices']);
    notices.reindexCompleted('t-1', ['invoices']);
    notices.reindexFailed('t-1', 'queue is down');
    notices.documentSyncFailed({ tenantId: 't-1', entityType: 'invoices', id: 'i-1', action: 'delete' }, 'down');

    expect(publish.mock.calls).toEqual([
      ['search.reindex.started', { tenantId: 't-1', entityTypes: ['invoices'], startedAt: now }],
      [
        'search.reindex.completed',
        { tenantId: 't-1', entityTypeCount: 1, entityTypes: ['invoices'], completedAt: now },
      ],
      ['search.reindex.failed', { tenantId: 't-1', message: 'queue is down', error: 'queue is down', failedAt: now }],
      [
        'search.document.sync_failed',
        { tenantId: 't-1', entityType: 'invoices', id: 'i-1', action: 'delete', error: 'down', failedAt: now },
      ],
    ]);
    expect(SEARCH_EVENTS.map(({ type }) => type)).toEqual(publish.mock.calls.map(([type]) => type));
  });
});
