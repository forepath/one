import { SEARCH_SETTINGS } from './constants/search.settings';
import search from './search.area';

describe('the area for the search', () => {
  it('brings its scope, its setting and the events of the index', () => {
    expect(search.key).toBe('search');
    expect(search.scopes).toEqual(['search:read']);
    expect(SEARCH_SETTINGS.definitions.map(({ key }) => key)).toEqual(['SEARCH_REINDEX_INTERVAL']);
    expect(search.events?.map(({ type }) => type)).toEqual([
      'search.reindex.started',
      'search.reindex.completed',
      'search.reindex.failed',
      'search.document.sync_failed',
    ]);
  });

  it('shows only a failed rebuild in the consoles', () => {
    expect(search.events?.filter(({ notice }) => notice).map(({ type }) => type)).toEqual(['search.reindex.failed']);
  });
});
