import { toHostTarget } from './compose-project-targets.utils';

describe('compose-project-targets.utils', () => {
  it('passes the target on that Containers gave', () => {
    const target = { subscriptionId: 'sub-1', itemId: 'item-1', item: { id: 'item-1' }, ownerUserId: 'user-1' };

    expect(toHostTarget(target as never)).toBe(target);
  });

  it('refuses one that somebody else made', () => {
    expect(() => toHostTarget({ subscriptionId: 'sub-1', itemId: 'item-1' } as never)).toThrow('getTarget');
  });
});
