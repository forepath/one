import { createSearchIndexArea } from './search-index.area';

class Notices {
  reindexStarted = jest.fn();
  reindexCompleted = jest.fn();
  reindexFailed = jest.fn();
  documentSyncFailed = jest.fn();
}

describe('createSearchIndexArea', () => {
  it('brings jobs only for products that want them', () => {
    expect(createSearchIndexArea({ mappings: {} }).queueJobs).toEqual([]);
    expect(
      createSearchIndexArea({ mappings: {}, reindex: { notices: Notices } }).queueJobs?.map(({ name }) => name),
    ).toEqual(['search-index-sync', 'search-reindex']);
  });
});
