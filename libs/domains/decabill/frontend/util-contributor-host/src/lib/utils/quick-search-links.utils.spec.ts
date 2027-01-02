import type { QuickSearchTarget } from '@forepath/shared/frontend/util-contributor-ui';

import { moduleDetail, modulePage, moduleServiceTab } from './quick-search-links.utils';

describe('links of search results', () => {
  const customer: QuickSearchTarget = { id: 'r-1', parentId: 'sub', itemId: 'item', area: 'customer' };
  const admin: QuickSearchTarget = { ...customer, area: 'admin' };

  it('lead to the page of the person', () => {
    expect(modulePage('domains')(customer)).toEqual({ commands: ['/addons/domains'] });
    expect(moduleDetail('domains')(admin)).toEqual({ commands: ['/administration/extensions/domains', 'r-1'] });
  });

  it('lead to the tab of the service, or to the list without one', () => {
    const link = moduleServiceTab('backups', 'backups');

    expect(link(customer)).toEqual({ commands: ['/subscriptions', 'sub', 'services', 'item', 'backups'] });
    expect(link(admin).commands[0]).toBe('/administration/subscriptions');
    expect(link({ ...customer, itemId: null })).toEqual({ commands: ['/addons/backups'] });
  });
});
