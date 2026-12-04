import {
  limitActionCenterSql,
  type ActionCenterSqlRunner,
  taskGroup,
  toCount,
  toDateString,
  toIsoString,
  type ActionCenterCollectContext,
  type ActionCenterGroupDraft,
  type ActionCenterSource,
} from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { DECABILL_ACTION_TYPES as T } from './decabill-action-center.types';

/** Licence checks due within this many days are shown. */
const LICENCE_LEAD_DAYS = 14;

/**
 * Fleet to-dos of the tenant: overdue / due maintenance and inspections (by date or odometer), drivers whose licence
 * check is due, overdue or failed, logbook entries to complete (imported trips without purpose / driver) and open
 * accidents.
 */
@Injectable()
export class BillingVehiclesActionSource implements ActionCenterSource {
  readonly key = 'decabill.vehicles';
  readonly types = [
    T.vehicleMaintenanceOverdue,
    T.vehicleMaintenanceDue,
    T.vehicleLicenceChecksDue,
    T.vehicleTripsIncomplete,
    T.vehicleAccidentsOpen,
  ];

  private readonly sql: ActionCenterSqlRunner;

  constructor(dataSource: DataSource) {
    this.sql = limitActionCenterSql(dataSource);
  }

  async collect(context: ActionCenterCollectContext): Promise<ActionCenterGroupDraft[]> {
    const tenantId = context.scopeKey;
    const limit = context.itemLimit;
    const maintenance = (overdue: boolean) =>
      this.sql.query(
        `SELECT m.id, m.vehicle_id, m.kind, m.title, m.next_due_on::text AS next_due_on, m.next_due_km,
                v.license_plate, v.odometer_km, m.updated_at, COUNT(*) OVER () AS total
           FROM billing_vehicle_maintenance_items m JOIN billing_vehicles v ON v.id = m.vehicle_id
          WHERE m.tenant_id = $1 AND m.active AND v.status <> 'disposed'
            AND ${
              overdue
                ? `((m.next_due_on IS NOT NULL AND m.next_due_on < CURRENT_DATE)
                    OR (m.next_due_km IS NOT NULL AND m.next_due_km <= v.odometer_km))`
                : `NOT ((m.next_due_on IS NOT NULL AND m.next_due_on < CURRENT_DATE)
                        OR (m.next_due_km IS NOT NULL AND m.next_due_km <= v.odometer_km))
                   AND ((m.next_due_on IS NOT NULL AND m.next_due_on <= CURRENT_DATE + m.lead_days)
                        OR (m.next_due_km IS NOT NULL AND m.next_due_km - v.odometer_km <= m.lead_km))`
            }
          ORDER BY m.next_due_on ASC NULLS LAST, m.next_due_km ASC NULLS LAST
          LIMIT $2`,
        [tenantId, limit],
      ) as Promise<
        Array<{
          id: string;
          vehicle_id: string;
          kind: string;
          title: string;
          next_due_on: string | null;
          next_due_km: number | null;
          license_plate: string;
          odometer_km: number;
          updated_at: Date;
          total: string;
        }>
      >;
    const [overdue, due, licences, trips, accidents] = await Promise.all([
      maintenance(true),
      maintenance(false),
      this.sql.query(
        `SELECT latest.id, latest.driver_key, latest.driver_name, latest.result,
                latest.next_check_due::text AS next_check_due, latest.created_at FROM (
           SELECT DISTINCT ON (c.driver_key) c.id, c.driver_key, c.driver_name, c.result, c.next_check_due, c.created_at
             FROM billing_vehicle_licence_checks c WHERE c.tenant_id = $1
            ORDER BY c.driver_key, c.checked_on DESC, c.created_at DESC
         ) latest
         WHERE latest.next_check_due <= CURRENT_DATE + ${LICENCE_LEAD_DAYS} OR latest.result <> 'valid'
         ORDER BY latest.next_check_due ASC LIMIT $2`,
        [tenantId, limit],
      ) as Promise<
        Array<{
          id: string;
          driver_key: string;
          driver_name: string;
          result: string;
          next_check_due: string;
          created_at: Date;
        }>
      >,
      this.sql.query(
        `SELECT t.id, t.vehicle_id, t.sequence, t.started_at, v.license_plate, COUNT(*) OVER () AS total
           FROM billing_vehicle_trips t JOIN billing_vehicles v ON v.id = t.vehicle_id
          WHERE t.tenant_id = $1 AND t.status = 'incomplete'
          ORDER BY t.started_at ASC LIMIT $2`,
        [tenantId, limit],
      ) as Promise<
        Array<{
          id: string;
          vehicle_id: string;
          sequence: number;
          started_at: Date;
          license_plate: string;
          total: string;
        }>
      >,
      this.sql.query(
        `SELECT a.id, a.accident_number, a.status, a.occurred_at, v.license_plate, COUNT(*) OVER () AS total
           FROM billing_vehicle_accidents a JOIN billing_vehicles v ON v.id = a.vehicle_id
          WHERE a.tenant_id = $1 AND a.status <> 'closed'
          ORDER BY a.occurred_at ASC LIMIT $2`,
        [tenantId, limit],
      ) as Promise<
        Array<{
          id: string;
          accident_number: string;
          status: string;
          occurred_at: Date;
          license_plate: string;
          total: string;
        }>
      >,
    ]);
    const maintenanceItems = (rows: Awaited<ReturnType<typeof maintenance>>) =>
      rows.map((row) => ({
        id: row.id,
        occurredAt: toIsoString(row.updated_at),
        params: {
          vehicleId: row.vehicle_id,
          licensePlate: row.license_plate,
          kind: row.kind,
          title: row.title,
          dueOn: row.next_due_on ? toDateString(row.next_due_on) : null,
          dueKm: row.next_due_km,
          odometerKm: row.odometer_km,
        },
      }));

    return [
      ...taskGroup(
        { type: T.vehicleMaintenanceOverdue, category: 'fleet', severity: 'danger' },
        toCount(overdue[0]?.total),
        maintenanceItems(overdue),
      ),
      ...taskGroup(
        { type: T.vehicleMaintenanceDue, category: 'fleet', severity: 'warning' },
        toCount(due[0]?.total),
        maintenanceItems(due),
      ),
      ...taskGroup(
        { type: T.vehicleLicenceChecksDue, category: 'fleet', severity: 'warning' },
        licences.length,
        licences.map((row) => ({
          id: row.driver_key,
          occurredAt: toIsoString(row.created_at),
          params: { driverName: row.driver_name, result: row.result, dueOn: toDateString(row.next_check_due) },
        })),
      ),
      ...taskGroup(
        { type: T.vehicleTripsIncomplete, category: 'fleet', severity: 'warning' },
        toCount(trips[0]?.total),
        trips.map((row) => ({
          id: row.id,
          occurredAt: toIsoString(row.started_at),
          params: { vehicleId: row.vehicle_id, licensePlate: row.license_plate, sequence: row.sequence },
        })),
      ),
      ...taskGroup(
        { type: T.vehicleAccidentsOpen, category: 'fleet', severity: 'info' },
        toCount(accidents[0]?.total),
        accidents.map((row) => ({
          id: row.id,
          occurredAt: toIsoString(row.occurred_at),
          params: { accidentNumber: row.accident_number, status: row.status, licensePlate: row.license_plate },
        })),
      ),
    ];
  }
}
