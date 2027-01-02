import { LostLeaseError } from './lost-lease-error.utils';

describe('LostLeaseError', () => {
  it('says that somebody else goes on', () => {
    expect(new LostLeaseError()).toBeInstanceOf(Error);
    expect(new LostLeaseError().message).toBe('Another process continues the operation');
  });
});
