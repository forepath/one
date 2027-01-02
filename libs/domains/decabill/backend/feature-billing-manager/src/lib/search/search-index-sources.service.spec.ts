import { SearchIndexSourcesService } from './search-index-sources.service';
import { SEARCH_INDEX_ORDER } from './search-index.constants';

describe('SearchIndexSourcesService', () => {
  it('names every kind once, in the order of the events, also those of areas', () => {
    const ofAreas = [
      'document-templates',
      'documents',
      'document-building-blocks',
      'employee-profiles',
      'customer-profiles',
    ].map((entityType) => ({
      kind: { entityType },
    }));
    const registrations = { contributions: () => [{ value: { listSources: () => ofAreas } }] };
    const service = new SearchIndexSourcesService({} as never, registrations as never);

    expect(service.listSources().map(({ kind }) => kind.entityType)).toEqual(SEARCH_INDEX_ORDER);
  });
});
