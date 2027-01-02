import { APP_STORE_PAGES } from '../constants/application-store-pages.constants';

import { APP_STORE_QUICK_SEARCH } from './application-store.quick-search';

const valuesOf = (key: 'type' | 'page') => [...new Set(APP_STORE_QUICK_SEARCH.map((source) => source[key]))];

describe('quick search of the Application Store', () => {
  it('finds applications on their page, with the permission of the list', () => {
    expect(valuesOf('type')).toEqual(['application-store.installation']);
    expect(valuesOf('page')).toEqual(['applications']);
    expect(APP_STORE_PAGES.map(({ id }) => id)).toContain('applications');
    expect(new Set(APP_STORE_QUICK_SEARCH.flatMap(({ scopes }) => scopes))).toEqual(
      new Set(['applications:read', 'applications:admin']),
    );
  });

  it('never reads settings or secrets', () => {
    expect(JSON.stringify(APP_STORE_QUICK_SEARCH.map(({ select }) => select))).not.toMatch(
      /values|env|outputs|compose/i,
    );
  });
});
