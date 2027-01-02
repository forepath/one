import { later } from '../testing/alert-fixtures.testing';

import { fairOrder } from './alert-evaluation.utils';

describe('alert evaluation', () => {
  it('serves the longest-waiting service first and customers in turns', () => {
    const item = (id: string, userId: string) => ({ id, subscription: { userId } }) as never;
    const order = fairOrder(
      [item('a1', 'alice'), item('a2', 'alice'), item('a3', 'alice'), item('b1', 'bob'), item('c1', 'carol')],
      new Map([
        ['a1', later(-9)],
        ['a2', later(-8)],
        ['a3', later(-10)],
        ['b1', later(-1)],
        ['c1', later(-2)],
      ]),
    );

    expect(order.map(({ id }) => id)).toEqual(['a3', 'c1', 'b1', 'a1', 'a2']);
  });
});
