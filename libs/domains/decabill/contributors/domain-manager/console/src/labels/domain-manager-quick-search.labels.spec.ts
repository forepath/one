import { domainQuickSearchKinds } from './domain-manager-quick-search.labels';

describe('domainQuickSearchKinds', () => {
  const kinds = domainQuickSearchKinds();
  const link = (area: string): string =>
    kinds['domain-manager.domain'].link({ area, id: 'id-1' } as never).commands.join('/');

  it('names every kind the backend answers with', () => {
    expect(Object.keys(kinds)).toEqual(['domain-manager.domain']);
  });

  it('stays in the area of the record', () => {
    expect(link('customer')).toBe('/addons/registered-domains/id-1');
    expect(link('admin')).toBe('/administration/extensions/registered-domains/id-1');
  });
});
