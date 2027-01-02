import type { LiveViewer } from '@forepath/shared/backend/util-live';

import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';

import { CustomersLiveAccess } from './customers-live.access';

describe('CustomersLiveAccess', () => {
  const listOwners = jest.fn();
  const get = jest.fn(() => ({ listOwners }));
  const access = new CustomersLiveAccess({ get } as never);
  const viewer = (role: string, scopes = ['customer_profile:admin']): LiveViewer => ({
    userId: 'u1',
    scopeKey: 'default',
    roles: [role],
    usesToken: true,
    hasScope: (scope) => scopes.includes(scope),
  });

  it.each([
    ['admin', true],
    ['manager', true],
    ['user', false],
  ])('for the role %s answers %s', (role, expected) => {
    expect(access.canReadAll(viewer(role))).toBe(expected);
  });

  it('needs the scope of the routes for staff', () => {
    expect(access.canReadAll(viewer('admin', []))).toBe(false);
  });

  it('tells customers about their own entries', async () => {
    listOwners.mockResolvedValue([{ id: 'a', userId: 'u1' }]);

    await expect(access.readersOf(['a', 'b'])).resolves.toEqual(new Map([['a', ['u1']]]));
    expect(listOwners).toHaveBeenCalledWith(['a', 'b']);
    expect(get).toHaveBeenCalledWith(CustomerProfilesRepository, { strict: false });
  });
});
