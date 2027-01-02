import {
  type CustomerOverviewCounts,
  type CustomerReferenceValue,
  EMPLOYEE_TRUST_SCORE_FACTOR_CONFIG as CONFIG,
  type EmployeeMonthlyHours,
  type EmployeeOverviewCounts,
  type EmployeeTimeEntry,
  type EmployeeTimeEntryFilter,
  type ProfileContribution,
  TrustFactorSource,
  type TrustScoreFactor,
  type TrustScoreSubject,
} from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import {
  ACCOUNT_IN_TENANT,
  listUsedReferencesOf,
  plural,
  queryOf,
  type Row,
  toAmounts,
  toDate,
  toNumber,
} from './profile-counts.utils';

/** Entries belong to the tenant of the customer of their project. */
const ENTRY_IN_TENANT = `EXISTS (SELECT 1 FROM billing_projects p INNER JOIN users pu ON pu.id = p.user_id
                                  WHERE p.id = te.project_id AND pu.tenant_id = $2)`;
/** Without an employee, an entry belongs to the account that recorded it. */
const OF_EMPLOYEE = 'COALESCE(te.employee_user_id, te.recorded_by_user_id) = $1';
const ENTRIES_WITH_PROJECT = `FROM billing_project_time_entries te
         INNER JOIN billing_projects p ON p.id = te.project_id
         INNER JOIN users u ON u.id = p.user_id`;
const textOrNull = (value: unknown): string | null => (value as string | null) ?? null;

/** Projects of a customer, and what an employee did in them. */
@Injectable()
export class ProjectsOfProfilesService implements ProfileContribution {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async countForCustomer({ userId }: { userId: string }): Promise<Partial<CustomerOverviewCounts<Date>>> {
    const [row] = await queryOf(
      this.dataSource,
      userId,
      `SELECT COUNT(*) AS total FROM billing_projects WHERE user_id = $1 AND ${ACCOUNT_IN_TENANT}`,
    );

    return { projects: toNumber(row?.['total']) };
  }

  async countForEmployee({ userId }: { userId: string }): Promise<Partial<EmployeeOverviewCounts>> {
    const [[time], monthly, [tickets]] = await Promise.all([
      queryOf(
        this.dataSource,
        userId,
        `SELECT COALESCE(SUM(duration_minutes) FILTER (WHERE started_at >= now() - interval '3 months'), 0) AS m3,
                COALESCE(SUM(duration_minutes), 0) AS m12,
                COUNT(DISTINCT project_id) FILTER (WHERE started_at >= now() - interval '90 days') AS projects
           FROM billing_project_time_entries te
          WHERE ${OF_EMPLOYEE} AND started_at >= now() - interval '12 months' AND ${ENTRY_IN_TENANT}`,
      ),
      queryOf(
        this.dataSource,
        userId,
        `SELECT to_char(date_trunc('month', started_at), 'YYYY-MM-01') AS month,
                COALESCE(cost_currency, '') AS currency,
                SUM(duration_minutes) AS minutes,
                SUM(duration_minutes * COALESCE(cost_rate_net, 0) / 60.0) AS amount
           FROM billing_project_time_entries te
          WHERE ${OF_EMPLOYEE} AND started_at >= date_trunc('month', now()) - interval '11 months'
            AND ${ENTRY_IN_TENANT}
          GROUP BY 1, 2
          ORDER BY 1`,
      ),
      queryOf(
        this.dataSource,
        userId,
        `SELECT COUNT(*) AS total FROM billing_project_tickets t
          WHERE t.created_by_user_id = $1
            AND EXISTS (SELECT 1 FROM billing_projects p INNER JOIN users pu ON pu.id = p.user_id
                         WHERE p.id = t.project_id AND pu.tenant_id = $2)`,
      ),
    ]);
    const monthlyHours = this.sumByMonth(monthly);
    const costs = new Map<string, number>();

    for (const { currency, amount } of monthlyHours.flatMap(({ cost }) => cost)) {
      costs.set(currency, (costs.get(currency) ?? 0) + amount);
    }

    return {
      minutesLast3Months: toNumber(time?.['m3']),
      minutesLast12Months: toNumber(time?.['m12']),
      costLast12Months: [...costs].map(([currency, amount]) => ({
        currency,
        amount: Math.round(amount * 100) / 100,
      })),
      activeProjects: toNumber(time?.['projects']),
      ticketsCreated: toNumber(tickets?.['total']),
      monthlyHours,
    };
  }

  async listUsedReferences(
    userId: string,
    references: readonly CustomerReferenceValue[],
  ): Promise<CustomerReferenceValue[]> {
    return await listUsedReferencesOf(
      this.dataSource,
      { table: 'billing_projects', condition: 'TRUE' },
      userId,
      references,
    );
  }

  async listTrustFactors({ kind, userId }: TrustScoreSubject): Promise<TrustScoreFactor[]> {
    if (kind !== 'employee' || !userId) return [];

    const { id, points, minMonths, windowMonths } = CONFIG.regularTimeTracking;
    const [row] = await queryOf(
      this.dataSource,
      userId,
      `SELECT COUNT(DISTINCT date_trunc('month', te.started_at)) AS months
         ${ENTRIES_WITH_PROJECT}
        WHERE ${OF_EMPLOYEE}
          AND u.tenant_id = $2
          AND te.started_at >= date_trunc('month', now()) - make_interval(months => $3::int - 1)`,
      windowMonths,
    );
    const months = toNumber(row?.['months']);

    return months >= minMonths
      ? [
          {
            id,
            label: 'Regular time tracking',
            description: `Time was recorded in ${plural(months, 'month')} of the last ${windowMonths}.`,
            points,
            source: TrustFactorSource.EMPLOYEE,
            metadata: { months, windowMonths },
          },
        ]
      : [];
  }

  async listTimeEntries(
    userId: string,
    { limit, offset, from, to }: EmployeeTimeEntryFilter<Date> & { limit: number; offset: number },
  ): Promise<{ items: EmployeeTimeEntry<Date>[]; total: number }> {
    const where = `${OF_EMPLOYEE} AND u.tenant_id = $2
       AND ($3::timestamp IS NULL OR te.started_at >= $3) AND ($4::timestamp IS NULL OR te.started_at < $4)`;
    const period = [from ?? null, to ?? null];
    const [[count], rows] = await Promise.all([
      queryOf(this.dataSource, userId, `SELECT COUNT(*) AS total ${ENTRIES_WITH_PROJECT} WHERE ${where}`, ...period),
      queryOf(
        this.dataSource,
        userId,
        `SELECT te.id, te.project_id, p.name AS project_name, te.ticket_id, t.title AS ticket_title, te.description,
                te.started_at, te.ended_at, te.duration_minutes, te.cost_rate_net, te.cost_currency, te.invoice_id,
                te.billed_at
           ${ENTRIES_WITH_PROJECT}
           LEFT JOIN billing_project_tickets t ON t.id = te.ticket_id
          WHERE ${where}
          ORDER BY te.started_at DESC, te.id
          LIMIT $5 OFFSET $6`,
        ...period,
        limit,
        offset,
      ),
    ]);

    return { total: toNumber(count?.['total']), items: rows.map((row) => this.toTimeEntry(row)) };
  }

  private toTimeEntry(row: Row): EmployeeTimeEntry<Date> {
    return {
      id: String(row['id']),
      projectId: String(row['project_id']),
      projectName: String(row['project_name'] ?? ''),
      ticketId: textOrNull(row['ticket_id']),
      ticketTitle: textOrNull(row['ticket_title']),
      description: textOrNull(row['description']),
      startedAt: new Date(row['started_at'] as string),
      endedAt: new Date(row['ended_at'] as string),
      durationMinutes: toNumber(row['duration_minutes']),
      costRateNet: row['cost_rate_net'] == null ? null : Number(row['cost_rate_net']),
      costCurrency: textOrNull(row['cost_currency']),
      invoiceId: textOrNull(row['invoice_id']),
      billedAt: toDate(row['billed_at']),
    };
  }

  /** Rows come per month and currency. Hours without a currency have no cost. */
  private sumByMonth(rows: readonly Row[]): EmployeeMonthlyHours[] {
    const byMonth = new Map<string, EmployeeMonthlyHours>();

    for (const row of rows) {
      const month = String(row['month']);
      const entry = byMonth.get(month) ?? { month, minutes: 0, cost: [] };

      entry.minutes += toNumber(row['minutes']);
      entry.cost.push(...toAmounts([row]));
      byMonth.set(month, entry);
    }

    return [...byMonth.values()];
  }
}
