import { SearchIndexSourcesService } from './search-index-sources.service';
import { SEARCH_INDEX_ORDER } from './search-index.constants';

describe('SearchIndexSourcesService', () => {
  it('names every kind once, in the order of the events', () => {
    const service = new SearchIndexSourcesService({} as never);

    expect(service.listSources().map(({ kind }) => kind.entityType)).toEqual(SEARCH_INDEX_ORDER);
  });
});
