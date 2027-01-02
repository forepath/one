import { isDomainUpdate } from './domain-changes.utils';

describe('isDomainUpdate', () => {
  it('knows which changes are answered with the domain', () => {
    expect([isDomainUpdate('renew'), isDomainUpdate('setContacts')]).toEqual([true, true]);
    expect([isDomainUpdate('resendVerification'), isDomainUpdate('saveContact')]).toEqual([false, false]);
  });
});
