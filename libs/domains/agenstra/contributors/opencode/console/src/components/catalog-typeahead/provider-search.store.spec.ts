import { TestBed } from '@angular/core/testing';

import { CATALOG_SEARCH_DELAY_MS, CATALOG_SEARCH_LIMIT } from '../../constants/editor.constants';
import { createEditor } from '../../testing/editor.testing';

import { ProviderSearchStore } from './provider-search.store';

describe('ProviderSearchStore', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('offers for each field what it does not have yet', () => {
    const { facade } = createEditor({
      config: { providers: { openai: {} }, enabled_providers: ['anthropic'], disabled_providers: ['plain'] },
    });
    const search = TestBed.inject(ProviderSearchStore);

    search.search('override', 'a');
    jest.advanceTimersByTime(CATALOG_SEARCH_DELAY_MS);
    const offered = (field: Parameters<typeof search.listSuggestions>[0]) =>
      search.listSuggestions(field).map(({ id }) => id);

    expect(facade.searchProviders).toHaveBeenCalledWith('a', CATALOG_SEARCH_LIMIT);
    expect(offered('override')).toEqual(['anthropic', 'plain']);
    expect(offered('enabled_providers')).toEqual(['openai', 'plain']);
    expect(offered('disabled_providers')).toEqual(['anthropic', 'openai']);
    expect(offered('model_allow')).toEqual(['anthropic']);
    expect(search.describe(search.listSuggestions('override')[0])).toEqual({
      key: 'anthropic',
      label: 'Anthropic (anthropic)',
    });
  });
});
