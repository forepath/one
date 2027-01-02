import { searchNotices } from './search.notices';

describe('searchNotices', () => {
  it('tells staff that results may be incomplete', () => {
    expect(searchNotices().events).toEqual({
      'search.reindex.failed': {
        title: 'Search index rebuild failed',
        message: 'The search index could not be rebuilt. Search results may be incomplete.',
      },
    });
  });
});
