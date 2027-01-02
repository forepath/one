import { profilesQuickSearch } from './profiles-quick-search.labels';

describe('profilesQuickSearch', () => {
  it('opens the page of the record', () => {
    const links = Object.entries(profilesQuickSearch()).map(([kind, { link }]) => [kind, link({ id: 'p1' } as never)]);

    expect(Object.fromEntries(links)).toEqual({
      'customer-profiles': { commands: ['/administration/customer-profiles', 'p1'] },
      'supplier-profiles': { commands: ['/administration/supplier-profiles', 'p1'] },
      'employee-profiles': { commands: ['/administration/employee-profiles', 'p1'] },
    });
  });
});
