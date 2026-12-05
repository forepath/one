import { DataSource } from 'typeorm';

import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';

import { VehicleRemindersService } from './vehicle-reminders.service';

jest.mock('../utils/vehicle-scope.util', () => ({
  ...jest.requireActual('../utils/vehicle-scope.util'),
  publishVehicleEvent: jest.fn(),
  intSetting: jest.fn(() => 0),
}));

const { publishVehicleEvent } = require('../utils/vehicle-scope.util') as { publishVehicleEvent: jest.Mock };

describe('VehicleRemindersService', () => {
  beforeEach(() => jest.clearAllMocks());

  it('publishes one event per returned row of UPDATE ... RETURNING ([rows, count] on Postgres)', async () => {
    const overdueRow = {
      id: 'm-1',
      vehicle_id: 'v-1',
      kind: 'inspection',
      next_due_on: '2026-11-01',
      next_due_km: null,
      odometer_km: 1000,
    };
    const licenceRow = { id: 'l-1', driver_user_id: 'u-1', next_check_due: '2026-12-10' };
    const query = jest
      .fn()
      .mockResolvedValueOnce([[overdueRow], 1])
      .mockResolvedValueOnce([[], 0])
      .mockResolvedValueOnce([[licenceRow], 1])
      .mockResolvedValueOnce([[], 0]);
    const service = new VehicleRemindersService(
      { query } as unknown as DataSource,
      {} as unknown as BillingNotificationPublisher,
    );
    const result = await service.run('tenant-a');

    expect(result).toEqual(
      expect.objectContaining({
        maintenanceOverdue: 1,
        maintenanceDue: 0,
        licenceChecksDue: 1,
        licenceChecksOverdue: 0,
      }),
    );
    expect(publishVehicleEvent).toHaveBeenCalledTimes(2);
    expect(publishVehicleEvent).toHaveBeenCalledWith(
      expect.anything(),
      'tenant-a',
      'vehicle.maintenance.overdue',
      expect.objectContaining({ maintenance: expect.objectContaining({ id: 'm-1', vehicleId: 'v-1' }) }),
    );
    expect(publishVehicleEvent).toHaveBeenCalledWith(
      expect.anything(),
      'tenant-a',
      'vehicle.licence_check.due',
      expect.objectContaining({ licenceCheck: expect.objectContaining({ id: 'l-1' }) }),
    );
  });

  it('publishes nothing when no row was updated', async () => {
    const query = jest.fn().mockResolvedValue([[], 0]);
    const service = new VehicleRemindersService(
      { query } as unknown as DataSource,
      {} as unknown as BillingNotificationPublisher,
    );

    await service.run('tenant-a');

    expect(publishVehicleEvent).not.toHaveBeenCalled();
  });
});
