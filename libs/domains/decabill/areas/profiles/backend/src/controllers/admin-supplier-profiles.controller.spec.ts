import 'reflect-metadata';

import { REQUIRE_SCOPES_KEY, USERS_ROLES_KEY, UserRole } from '@forepath/shared/backend/util-access';

import { AdminSupplierProfilesController } from './admin-supplier-profiles.controller';

describe('AdminSupplierProfilesController', () => {
  it('keeps the supplier scope and roles on the new detail endpoints', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminSupplierProfilesController)).toEqual([
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);
    expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, AdminSupplierProfilesController)).toEqual([
      'supplier_profile:admin',
    ]);
  });

  it('serves overview and trust score through the profile overview service', async () => {
    const overview = {
      getSupplierOverview: jest.fn().mockResolvedValue({ profileId: 's1' }),
      getSupplierTrustScore: jest.fn().mockResolvedValue({ profileId: 's1', score: 100 }),
      recomputeSupplierTrustScore: jest.fn().mockResolvedValue({ profileId: 's1', score: 100 }),
    };
    const controller = new AdminSupplierProfilesController({} as never, overview as never);

    await expect(controller.overview('s1')).resolves.toEqual({ profileId: 's1' });
    await controller.getTrustScore('s1');
    await controller.recomputeTrustScore('s1');

    expect(overview.getSupplierTrustScore).toHaveBeenCalledWith('s1');
    expect(overview.recomputeSupplierTrustScore).toHaveBeenCalledWith('s1');
  });
});
