import type { CustomerTaskRecord } from '@forepath/decabill/frontend/util-contributor-host';

import { alertTaskLink } from './alert-links.utils';

describe('alertTaskLink', () => {
  const link = (params: object) => alertTaskLink({ params } as unknown as CustomerTaskRecord);

  it('opens the tab of the service, else the orders', () => {
    expect(link({ subscriptionId: 'a/b', serviceItemId: 'item-1' })).toBe(
      '/subscriptions/a%2Fb/services/item-1/alert-manager',
    );
    expect(link({ subscriptionId: 'sub-1' })).toBe('/orders');
  });
});
