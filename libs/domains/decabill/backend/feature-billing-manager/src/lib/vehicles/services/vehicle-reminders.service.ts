import { Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import {
  VEHICLE_POSITION_RETENTION_DAYS_DEFAULT,
  VEHICLE_POSITION_RETENTION_DAYS_SETTING,
} from '../constants/vehicle.constants';
import { intSetting, publishVehicleEvent } from '../utils/vehicle-scope.util';

export interface VehicleRemindersResult {
  maintenanceDue: number;
  maintenanceOverdue: number;
  licenceChecksDue: number;
  positionsPurged: number;
}

/**
 * Daily fleet job per tenant (`vehicle-reminders.coordinator`): webhooks for maintenance items entering their lead time
 * or becoming overdue and for licence checks falling due (each once per due date), and the purge of recorded positions
 * that belong to no trip after `BILLING_VEHICLE_POSITION_RETENTION_DAYS` (data minimisation; `0` keeps them).
 */
@Injectable()
export class VehicleRemindersService {
  private readonly logger = new Logger(VehicleRemindersService.name);

  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly publisher?: BillingNotificationPublisher,
  ) {}

  /** Runs inside the tenant context (tenant settings apply). */
  async run(tenantId: string): Promise<VehicleRemindersResult> {
    const overdue: Array<Record<string, unknown>> = await this.dataSource.query(
      `UPDATE billing_vehicle_maintenance_items m SET notified_overdue_at = now()
         FROM billing_vehicles v
        WHERE v.id = m.vehicle_id AND m.tenant_id = $1 AND m.active AND v.status <> 'disposed'
          AND m.notified_overdue_at IS NULL
          AND ((m.next_due_on IS NOT NULL AND m.next_due_on < CURRENT_DATE)
            OR (m.next_due_km IS NOT NULL AND m.next_due_km <= v.odometer_km))
      RETURNING m.id, m.vehicle_id, m.kind, m.title, m.next_due_on::text AS next_due_on, m.next_due_km,
                v.license_plate, v.odometer_km`,
      [tenantId],
    );
    const due: Array<Record<string, unknown>> = await this.dataSource.query(
      `UPDATE billing_vehicle_maintenance_items m SET notified_due_at = now()
         FROM billing_vehicles v
        WHERE v.id = m.vehicle_id AND m.tenant_id = $1 AND m.active AND v.status <> 'disposed'
          AND m.notified_due_at IS NULL AND m.notified_overdue_at IS NULL
          AND ((m.next_due_on IS NOT NULL AND m.next_due_on <= CURRENT_DATE + m.lead_days)
            OR (m.next_due_km IS NOT NULL AND m.next_due_km - v.odometer_km <= m.lead_km))
      RETURNING m.id, m.vehicle_id, m.kind, m.title, m.next_due_on::text AS next_due_on, m.next_due_km,
                v.license_plate, v.odometer_km`,
      [tenantId],
    );
    const licence: Array<Record<string, unknown>> = await this.dataSource.query(
      `UPDATE billing_vehicle_licence_checks c SET notified_due_at = now()
        WHERE c.id IN (
          SELECT DISTINCT ON (x.driver_key) x.id FROM billing_vehicle_licence_checks x
           WHERE x.tenant_id = $1 ORDER BY x.driver_key, x.checked_on DESC, x.created_at DESC)
          AND c.notified_due_at IS NULL AND c.next_check_due <= CURRENT_DATE + 14
      RETURNING c.id, c.driver_key, c.driver_user_id, c.driver_name, c.next_check_due::text AS next_check_due`,
      [tenantId],
    );

    for (const item of overdue) {
      publishVehicleEvent(this.publisher, tenantId, 'vehicle.maintenance.overdue', { maintenance: camel(item) });
    }

    for (const item of due) {
      publishVehicleEvent(this.publisher, tenantId, 'vehicle.maintenance.due', { maintenance: camel(item) });
    }

    for (const check of licence) {
      publishVehicleEvent(this.publisher, tenantId, 'vehicle.licence_check.due', { licenceCheck: camel(check) });
    }

    const retention = intSetting(
      VEHICLE_POSITION_RETENTION_DAYS_SETTING,
      VEHICLE_POSITION_RETENTION_DAYS_DEFAULT,
      0,
      3_650,
    );
    let positionsPurged = 0;

    if (retention > 0) {
      const purged: unknown = await this.dataSource.query(
        `DELETE FROM billing_vehicle_positions
          WHERE tenant_id = $1 AND trip_id IS NULL AND recorded_at < now() - ($2 || ' days')::interval`,
        [tenantId, String(retention)],
      );

      positionsPurged = Array.isArray(purged) && typeof purged[1] === 'number' ? purged[1] : 0;
    }

    const result = {
      maintenanceDue: due.length,
      maintenanceOverdue: overdue.length,
      licenceChecksDue: licence.length,
      positionsPurged,
    };

    if (due.length + overdue.length + licence.length + positionsPurged > 0) {
      this.logger.log(`Fleet reminders for ${tenantId}: ${JSON.stringify(result)}`);
    }

    return result;
  }
}

function camel(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()), value]),
  );
}
