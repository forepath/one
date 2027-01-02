import { Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { toVehicleLicenceCheckReminderWebhookPayload } from '../../notifications/vehicles/vehicles-event-payloads';
import { toVehicleMaintenanceReminderWebhookPayload } from '../../notifications/vehicles/vehicles-event-payloads';
import { VehiclesEventsService } from '../../notifications/vehicles/vehicles-events.service';
import {
  VEHICLE_POSITION_RETENTION_DAYS_DEFAULT,
  VEHICLE_POSITION_RETENTION_DAYS_SETTING,
} from '../constants/vehicle.constants';
import { intSetting, publishVehicleEvent } from '../utils/vehicle-scope.util';

export interface VehicleRemindersResult {
  maintenanceDue: number;
  maintenanceOverdue: number;
  licenceChecksDue: number;
  licenceChecksOverdue: number;
  positionsPurged: number;
}

/**
 * Rows of a raw `UPDATE ... RETURNING` (TypeORM 1 on Postgres answers `[rows, affectedCount]` for UPDATE/DELETE,
 * a plain row array for SELECT).
 */
function returnedRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) {
    return result[0] as Array<Record<string, unknown>>;
  }

  return Array.isArray(result) ? (result as Array<Record<string, unknown>>) : [];
}

/**
 * Daily fleet job per tenant (`vehicle-reminders.coordinator`): webhooks for maintenance items entering their lead time
 * or becoming overdue and for licence checks falling due or becoming overdue (each once per due date), and the purge of recorded positions
 * that belong to no trip after `BILLING_VEHICLE_POSITION_RETENTION_DAYS` (data minimisation; `0` keeps them).
 */
@Injectable()
export class VehicleRemindersService {
  private readonly logger = new Logger(VehicleRemindersService.name);

  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly publisher?: VehiclesEventsService,
  ) {}

  /** Runs inside the tenant context (tenant settings apply). */
  async run(tenantId: string): Promise<VehicleRemindersResult> {
    const overdue = returnedRows(
      await this.dataSource.query(
        `UPDATE billing_vehicle_maintenance_items m SET notified_overdue_at = now()
         FROM billing_vehicles v
        WHERE v.id = m.vehicle_id AND m.tenant_id = $1 AND m.active AND v.status <> 'disposed'
          AND m.notified_overdue_at IS NULL
          AND ((m.next_due_on IS NOT NULL AND m.next_due_on < CURRENT_DATE)
            OR (m.next_due_km IS NOT NULL AND m.next_due_km <= v.odometer_km))
      RETURNING m.id, m.vehicle_id, m.kind, m.next_due_on::text AS next_due_on, m.next_due_km, v.odometer_km`,
        [tenantId],
      ),
    );
    const due = returnedRows(
      await this.dataSource.query(
        `UPDATE billing_vehicle_maintenance_items m SET notified_due_at = now()
         FROM billing_vehicles v
        WHERE v.id = m.vehicle_id AND m.tenant_id = $1 AND m.active AND v.status <> 'disposed'
          AND m.notified_due_at IS NULL AND m.notified_overdue_at IS NULL
          AND ((m.next_due_on IS NOT NULL AND m.next_due_on <= CURRENT_DATE + m.lead_days)
            OR (m.next_due_km IS NOT NULL AND m.next_due_km - v.odometer_km <= m.lead_km))
      RETURNING m.id, m.vehicle_id, m.kind, m.next_due_on::text AS next_due_on, m.next_due_km, v.odometer_km`,
        [tenantId],
      ),
    );
    const licence = returnedRows(
      await this.dataSource.query(
        `UPDATE billing_vehicle_licence_checks c SET notified_due_at = now()
        WHERE c.id IN (
          SELECT DISTINCT ON (x.driver_key) x.id FROM billing_vehicle_licence_checks x
           WHERE x.tenant_id = $1 ORDER BY x.driver_key, x.checked_on DESC, x.created_at DESC)
          AND c.notified_due_at IS NULL
          AND c.next_check_due >= CURRENT_DATE AND c.next_check_due <= CURRENT_DATE + 14
      RETURNING c.id, c.driver_user_id, c.next_check_due::text AS next_check_due`,
        [tenantId],
      ),
    );
    // Latest check per driver past its due date (a newer check supersedes it and re-arms the reminders).
    const licenceOverdue = returnedRows(
      await this.dataSource.query(
        `UPDATE billing_vehicle_licence_checks c SET notified_overdue_at = now()
        WHERE c.id IN (
          SELECT DISTINCT ON (x.driver_key) x.id FROM billing_vehicle_licence_checks x
           WHERE x.tenant_id = $1 ORDER BY x.driver_key, x.checked_on DESC, x.created_at DESC)
          AND c.notified_overdue_at IS NULL AND c.next_check_due < CURRENT_DATE
      RETURNING c.id, c.driver_user_id, c.next_check_due::text AS next_check_due`,
        [tenantId],
      ),
    );

    for (const item of overdue) {
      publishVehicleEvent(this.publisher, tenantId, 'vehicle.maintenance.overdue', {
        maintenance: toVehicleMaintenanceReminderWebhookPayload(item),
      });
    }

    for (const item of due) {
      publishVehicleEvent(this.publisher, tenantId, 'vehicle.maintenance.due', {
        maintenance: toVehicleMaintenanceReminderWebhookPayload(item),
      });
    }

    for (const check of licence) {
      publishVehicleEvent(this.publisher, tenantId, 'vehicle.licence_check.due', {
        licenceCheck: toVehicleLicenceCheckReminderWebhookPayload(check),
      });
    }

    for (const check of licenceOverdue) {
      publishVehicleEvent(this.publisher, tenantId, 'vehicle.licence_check.overdue', {
        licenceCheck: toVehicleLicenceCheckReminderWebhookPayload(check),
      });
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
      licenceChecksOverdue: licenceOverdue.length,
      positionsPurged,
    };

    if (due.length + overdue.length + licence.length + licenceOverdue.length + positionsPurged > 0) {
      this.logger.log(`Fleet reminders for ${tenantId}: ${JSON.stringify(result)}`);
    }

    return result;
  }
}
