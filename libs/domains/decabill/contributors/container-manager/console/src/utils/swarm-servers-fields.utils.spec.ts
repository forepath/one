import { OPTIONS } from '../testing/container-swarms.testing';

import { eligibleServers, toAssignments } from './swarm-servers-fields.utils';

describe('servers of a swarm', () => {
  it('come from its network and are in no other swarm', () => {
    const ids = (canAddMembers: boolean) =>
      eligibleServers({ ...OPTIONS, canAddMembers }, 'net-1').map(({ itemId }) => itemId);

    expect([ids(false), ids(true)]).toEqual([['item-1'], ['item-1', 'item-2']]);
    expect(eligibleServers(null, 'net-1')).toEqual([]);
  });

  it('become managers or workers', () => {
    expect(toAssignments(OPTIONS, ['item-1', 'item-2'], ['item-1'])).toEqual([
      { subscriptionId: 'sub-1', itemId: 'item-1', role: 'manager' },
      { subscriptionId: 'sub-2', itemId: 'item-2', role: 'worker' },
    ]);
    expect(toAssignments(null, ['item-1'], [])).toEqual([]);
  });
});
