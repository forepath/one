import { defineJob, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { VehicleRemindersService } from '../vehicles/services/vehicle-reminders.service';

export interface VehicleRemindersPayload {
  tenantId: string;
}

@Injectable()
export class VehicleRemindersRunner implements JobRunner<VehicleRemindersPayload> {
  constructor(private readonly reminders: VehicleRemindersService) {}

  async run({ tenantId }: VehicleRemindersPayload): Promise<void> {
    await this.reminders.run(tenantId);
  }
}

/** Reminds of inspections and license checks, and deletes vehicle positions past their retention. */
export const vehicleRemindersJob = defineJob<VehicleRemindersPayload>({
  name: 'vehicle-reminders',
  queue: 'deadlines',
  schedule: {
    cron: '15 6 * * *',
    setting: 'BILLING_VEHICLE_REMINDERS_CRON',
    tz: 'Europe/Berlin',
    tzSetting: 'BILLING_ACCOUNTING_TIMEZONE',
  },
  per: 'tenant',
  run: VehicleRemindersRunner,
  id: ({ tenantId }) => ['vehicle-reminders', tenantId],
  timeout: '15m',
});
