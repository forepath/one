import { VehicleAccidentsService } from './vehicle-accidents.service';
import { VehicleFuelService } from './vehicle-fuel.service';
import { VehicleMaintenanceService } from './vehicle-maintenance.service';
import { VehicleTripsService } from './vehicle-trips.service';

/** The per-driver filter of the fleet lists (profile detail pages): it narrows the tenant-scoped query only. */
describe('fleet lists filtered by driver', () => {
  const driverUserId = '7f8b6a52-3c1d-4e2f-9a0b-1c2d3e4f5a6b';
  const qb = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
  };
  const dataSource = { getRepository: jest.fn(() => ({ createQueryBuilder: jest.fn(() => qb) })), query: jest.fn() };
  const scope = { tenantFilter: 'tenant-1' } as never;

  beforeEach(() => jest.clearAllMocks());

  const expectNarrowed = (alias: string) => {
    expect(qb.where).toHaveBeenCalledWith(`${alias}.tenant_id = :tenantId`, { tenantId: 'tenant-1' });
    expect(qb.andWhere).toHaveBeenCalledWith(`${alias}.driver_user_id = :driverUserId`, { driverUserId });
  };

  it('filters trips by driver together with the other filters', async () => {
    const service = new VehicleTripsService(dataSource as never, {} as never);

    await service.list(scope, { driverUserId, tripStatus: 'complete', search: 'x' });

    expectNarrowed('t');
    expect(qb.andWhere).toHaveBeenCalledWith('t.status = :tripStatus', { tripStatus: 'complete' });
  });

  it('filters fuel entries by driver', async () => {
    const service = new VehicleFuelService(dataSource as never, {} as never, {} as never);

    await service.list(scope, { driverUserId });

    expectNarrowed('f');
  });

  it('filters accidents by driver', async () => {
    const service = new VehicleAccidentsService(
      dataSource as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await service.list(scope, { driverUserId, openOnly: 'true' });

    expectNarrowed('a');
  });

  it('filters licence checks by driver user id next to the driver key', async () => {
    const service = new VehicleMaintenanceService(dataSource as never, {} as never);

    await service.listLicenceChecks(scope, { driverUserId, driverKey: 'name:jane' });

    expectNarrowed('c');
    expect(qb.andWhere).toHaveBeenCalledWith('c.driver_key = :driver', { driver: 'name:jane' });
  });

  it('does not filter by driver without the parameter', async () => {
    const service = new VehicleTripsService(dataSource as never, {} as never);

    await service.list(scope, {});

    expect(qb.andWhere).not.toHaveBeenCalledWith('t.driver_user_id = :driverUserId', expect.anything());
  });
});
