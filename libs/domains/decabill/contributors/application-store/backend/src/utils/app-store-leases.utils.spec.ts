import { leaseEnd } from './app-store-leases.utils';

describe('leaseEnd', () => {
  it('lets the database compute the end', () => {
    expect(leaseEnd(29.2)()).toBe('now() + make_interval(secs => 30)');
  });
});
