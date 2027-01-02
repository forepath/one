import { QuickSearchComponent } from './components/quick-search/quick-search.component';
import search, { loadQuickSearch } from './search.area-ui';

describe('the console part of the search', () => {
  it('brings its texts', () => {
    expect(search.key).toBe('search');
    expect(search.displayName?.()).toBe('Search');
    expect(Object.keys(search.labels?.settings ?? {})).toEqual(['SEARCH_REINDEX_INTERVAL']);
  });

  it('hands out the quick search', async () => {
    await expect(loadQuickSearch()).resolves.toBe(QuickSearchComponent);
  });
});
