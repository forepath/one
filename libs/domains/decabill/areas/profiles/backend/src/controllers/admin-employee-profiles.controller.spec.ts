import { REQUIRE_SCOPES_KEY, USERS_ROLES_KEY, UserRole } from '@forepath/shared/backend/util-access';

import { AdminEmployeeProfilesController } from './admin-employee-profiles.controller';
import { EmployeeProfileController } from './employee-profile.controller';

describe('Employee profile controllers', () => {
  it('keeps employee management admin-only (managers excluded)', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminEmployeeProfilesController)).toEqual([UserRole.ADMIN]);
    expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, AdminEmployeeProfilesController)).toEqual([
      'employee_profile:admin',
    ]);
  });

  it('serves the own profile to admins and managers only', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, EmployeeProfileController)).toEqual([UserRole.ADMIN, UserRole.MANAGER]);
  });

  it('caps the page size and passes the search through', async () => {
    const service = { list: jest.fn().mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 }) };
    const controller = new AdminEmployeeProfilesController(service as never, {} as never);

    await controller.list(10_000, -5, 'EMP-');

    expect(service.list).toHaveBeenCalledWith(200, 0, 'EMP-');
  });

  it('serves overview and trust score through the profile overview service', async () => {
    const overview = {
      getEmployeeOverview: jest.fn().mockResolvedValue({ profileId: 'e1' }),
      getEmployeeTrustScore: jest.fn().mockResolvedValue({ profileId: 'e1', score: 100 }),
      recomputeEmployeeTrustScore: jest.fn().mockResolvedValue({ profileId: 'e1', score: 100 }),
    };
    const controller = new AdminEmployeeProfilesController({} as never, overview as never);

    await controller.overview('e1', { user: { id: 'u1', roles: ['admin'] } } as never);
    await controller.getTrustScore('e1');
    await controller.recomputeTrustScore('e1');

    expect(overview.getEmployeeOverview).toHaveBeenCalledWith('e1', true);
    expect(overview.getEmployeeTrustScore).toHaveBeenCalledWith('e1');
    expect(overview.recomputeEmployeeTrustScore).toHaveBeenCalledWith('e1');
  });

  it('reads the own profile of the signed-in user', async () => {
    const service = { findOwn: jest.fn().mockResolvedValue(null) };
    const controller = new EmployeeProfileController(service as never);

    await expect(controller.get({ user: { id: 'u1', roles: ['manager'] } } as never)).resolves.toBeNull();
    expect(service.findOwn).toHaveBeenCalledWith('u1');
  });
});
