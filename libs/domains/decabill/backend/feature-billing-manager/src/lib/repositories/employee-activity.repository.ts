import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface EmployeeTrustStats {
  /** Distinct calendar months with recorded time in the window (current month included). */
  trackedMonths: number;
  /** Latest licence check of the employee as driver, null when never checked. */
  latestLicenceCheck: { result: string; nextCheckDue: string; licenceExpiresOn: string | null } | null;
  /** Accidents as driver with own or shared fault since `accidentsSince`. */
  faultAccidents: number;
  /** Trips as driver still incomplete (imported, not classified). */
  incompleteTrips: number;
}

export interface EmployeeTimeEntryRow {
  id: string;
  projectId: string;
  projectName: string;
  ticketId: string | null;
  ticketTitle: string | null;
  description: string | null;
  startedAt: Date;
  endedAt: Date;
  durationMinutes: number;
  costRateNet: number | null;
  costCurrency: string | null;
  invoiceId: string | null;
  billedAt: Date | null;
}

/**
 * Read-only aggregates of what an employee account did (time entries, vehicle logbook), scoped to the current
 * tenant. Time entries are tenant-scoped through their project's customer, vehicle data through `tenant_id`.
 */
@Injectable()
export class EmployeeActivityRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async trustStats(
    userId: string,
    options: { trackingWindowMonths: number; accidentsSince: Date },
  ): Promise<EmployeeTrustStats> {
    const tenantId = getRequiredTenantId();
    const [tracked, licence, accidents, trips] = await Promise.all([
      this.dataSource.query(
        `SELECT COUNT(DISTINCT date_trunc('month', te.started_at)) AS months
           FROM billing_project_time_entries te
           INNER JOIN billing_projects p ON p.id = te.project_id
           INNER JOIN users u ON u.id = p.user_id
          WHERE COALESCE(te.employee_user_id, te.recorded_by_user_id) = $1
            AND u.tenant_id = $2
            AND te.started_at >= date_trunc('month', now()) - make_interval(months => $3::int - 1)`,
        [userId, tenantId, options.trackingWindowMonths],
      ),
      this.dataSource.query(
        `SELECT result, next_check_due::text AS next_check_due, licence_expires_on::text AS licence_expires_on
           FROM billing_vehicle_licence_checks
          WHERE driver_user_id = $1 AND tenant_id = $2
          ORDER BY checked_on DESC, created_at DESC
          LIMIT 1`,
        [userId, tenantId],
      ),
      this.dataSource.query(
        `SELECT COUNT(*) AS count
           FROM billing_vehicle_accidents
          WHERE driver_user_id = $1 AND tenant_id = $2 AND fault IN ('own', 'shared') AND occurred_at >= $3`,
        [userId, tenantId, options.accidentsSince],
      ),
      this.dataSource.query(
        `SELECT COUNT(*) AS count
           FROM billing_vehicle_trips
          WHERE driver_user_id = $1 AND tenant_id = $2 AND status = 'incomplete'`,
        [userId, tenantId],
      ),
    ]);
    const latest = licence?.[0];

    return {
      trackedMonths: Number(tracked?.[0]?.months ?? 0),
      latestLicenceCheck: latest
        ? {
            result: String(latest.result),
            nextCheckDue: String(latest.next_check_due),
            licenceExpiresOn: latest.licence_expires_on ? String(latest.licence_expires_on) : null,
          }
        : null,
      faultAccidents: Number(accidents?.[0]?.count ?? 0),
      incompleteTrips: Number(trips?.[0]?.count ?? 0),
    };
  }

  /**
   * Time entries of one employee across all projects of the tenant, newest first. Entries without an explicit
   * employee belong to the recording account.
   */
  async listTimeEntries(
    userId: string,
    params: { limit: number; offset: number; from?: Date; to?: Date },
  ): Promise<{ items: EmployeeTimeEntryRow[]; total: number }> {
    const tenantId = getRequiredTenantId();
    const where = `COALESCE(te.employee_user_id, te.recorded_by_user_id) = $1 AND u.tenant_id = $2
       AND ($3::timestamp IS NULL OR te.started_at >= $3) AND ($4::timestamp IS NULL OR te.started_at < $4)`;
    const args = [userId, tenantId, params.from ?? null, params.to ?? null];
    const [count, rows] = await Promise.all([
      this.dataSource.query(
        `SELECT COUNT(*) AS total
           FROM billing_project_time_entries te
           INNER JOIN billing_projects p ON p.id = te.project_id
           INNER JOIN users u ON u.id = p.user_id
          WHERE ${where}`,
        args,
      ),
      this.dataSource.query(
        `SELECT te.id, te.project_id, p.name AS project_name, te.ticket_id, t.title AS ticket_title, te.description,
                te.started_at, te.ended_at, te.duration_minutes, te.cost_rate_net, te.cost_currency, te.invoice_id,
                te.billed_at
           FROM billing_project_time_entries te
           INNER JOIN billing_projects p ON p.id = te.project_id
           INNER JOIN users u ON u.id = p.user_id
           LEFT JOIN billing_project_tickets t ON t.id = te.ticket_id
          WHERE ${where}
          ORDER BY te.started_at DESC, te.id
          LIMIT $5 OFFSET $6`,
        [...args, params.limit, params.offset],
      ),
    ]);

    return {
      total: Number(count?.[0]?.total ?? 0),
      items: (rows as Array<Record<string, unknown>>).map((row) => ({
        id: String(row['id']),
        projectId: String(row['project_id']),
        projectName: String(row['project_name'] ?? ''),
        ticketId: (row['ticket_id'] as string | null) ?? null,
        ticketTitle: (row['ticket_title'] as string | null) ?? null,
        description: (row['description'] as string | null) ?? null,
        startedAt: new Date(row['started_at'] as string),
        endedAt: new Date(row['ended_at'] as string),
        durationMinutes: Number(row['duration_minutes'] ?? 0),
        costRateNet: row['cost_rate_net'] == null ? null : Number(row['cost_rate_net']),
        costCurrency: (row['cost_currency'] as string | null) ?? null,
        invoiceId: (row['invoice_id'] as string | null) ?? null,
        billedAt: row['billed_at'] ? new Date(row['billed_at'] as string) : null,
      })),
    };
  }
}
