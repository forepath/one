import { applicationStoreQuickSearch } from './application-store.quick-search';

describe('applicationStoreQuickSearch', () => {
  it('opens the swarm or the service', () => {
    const { link } = applicationStoreQuickSearch()['application-store.installation'];
    const record = {
      type: 'application-store.installation',
      area: 'customer',
      id: 'inst-1',
      title: 'docs',
      subtitle: 'wiki',
      number: null,
      parentId: null,
      itemId: null,
      swarmId: 'swarm-1',
      section: null,
    } as Parameters<typeof link>[0];

    expect(link(record)).toEqual({
      commands: ['/addons', 'swarms', 'swarm-1'],
      queryParams: { tab: 'applications' },
    });
    expect(link({ ...record, swarmId: null, parentId: 'sub-1', itemId: 'item-1' }).commands).toEqual([
      '/subscriptions',
      'sub-1',
      'services',
      'item-1',
      'application-store',
    ]);
  });
});
