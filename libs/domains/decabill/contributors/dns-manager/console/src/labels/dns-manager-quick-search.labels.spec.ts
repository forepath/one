import { dnsQuickSearchKinds } from './dns-manager-quick-search.labels';

describe('dnsQuickSearchKinds', () => {
  const kinds = dnsQuickSearchKinds();
  const link = (kind: string, area: string, itemId: string | null = 'item-1'): string =>
    kinds[kind].link({ area, id: 'id-1', parentId: 'parent-1', itemId } as never).commands.join('/');

  it('names every kind the backend answers with', () => {
    expect(Object.keys(kinds).sort()).toEqual(['dns-manager.subdomain', 'dns-manager.zone']);
  });

  it('stays in the area of the record', () => {
    expect(link('dns-manager.zone', 'customer')).toBe('/addons/domains/id-1');
    expect(link('dns-manager.zone', 'admin')).toBe('/administration/dns-zones/id-1');
    expect(link('dns-manager.subdomain', 'customer')).toBe('/subscriptions/parent-1/services/item-1/dns-manager');
  });
});
