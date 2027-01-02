import { joinableLabel } from './interconnect-services.utils';

describe('joinableLabel', () => {
  const service = {
    subscriptionId: 'sub-1',
    itemId: 'item-1',
    subscriptionNumber: 'SUB-1',
    hostname: 'web-1',
    name: 'Shop',
    planName: 'Cloud S',
    suspended: false,
    memberships: [],
  };

  it('uses the best name that is known and adds the number of the subscription', () => {
    expect(joinableLabel(service)).toBe('Shop, web-1 (SUB-1)');
    expect(joinableLabel({ ...service, name: 'web-1' })).toBe('web-1 (SUB-1)');
    expect(joinableLabel({ ...service, name: null, hostname: null })).toBe('Cloud S (SUB-1)');
    expect(joinableLabel({ ...service, name: null, hostname: null, planName: null })).toBe('SUB-1');
  });
});
