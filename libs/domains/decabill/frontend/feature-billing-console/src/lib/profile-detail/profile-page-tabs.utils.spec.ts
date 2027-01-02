import { profilePageTabs } from './profile-page-tabs.utils';

describe('profilePageTabs', () => {
  it('keeps the order the pages always had', () => {
    const ids = Object.fromEntries(
      Object.entries(profilePageTabs()).map(([page, tabs]) => [page, tabs.map(({ id }) => id)]),
    );

    expect(ids).toEqual({
      'customer-profile': [
        'subscriptions',
        'invoices',
        'offers',
        'orders',
        'shipments',
        'dunning',
        'projects',
        'documents',
        'cloud-accounts',
        'dns-accounts',
      ],
      'employee-profile': ['time', 'trips', 'fuel', 'accidents', 'licences', 'lendings', 'documents'],
      'supplier-profile': ['invoices', 'contracts', 'articles', 'documents'],
    });
  });

  it('tells a tab which record and account it is about', () => {
    const [tab] = profilePageTabs()['customer-profile'];

    expect(tab.toInputs?.({ recordId: 'p1', userId: 'u1', name: 'ACME' } as never)).toEqual({
      tab: 'subscriptions',
      recordId: 'p1',
      userId: 'u1',
      name: 'ACME',
    });
  });
});
