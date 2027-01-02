import {
  CUSTOMER_REFERENCE_COLUMN_BY_KIND,
  type CustomerReferenceValue,
  type CurrencyAmount,
} from '@decabill/profiles-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import type { DataSource, EntityManager } from 'typeorm';

export type Row = Record<string, unknown>;

/** `$1` is the account, `$2` the tenant. For tables that only know the account. */
export const ACCOUNT_IN_TENANT = 'EXISTS (SELECT 1 FROM users u WHERE u.id = $1 AND u.tenant_id = $2)';
export const OPEN_INVOICE_STATUSES = ['issued', 'partially_paid', 'overdue'];

export const toNumber = (value: unknown): number => Number(value ?? 0) || 0;
export const toDate = (value: unknown): Date | null => (value == null ? null : new Date(value as string));

/** Rounded amounts per currency, without those that are zero. */
export const toAmounts = (rows: readonly Row[]): CurrencyAmount[] =>
  rows
    .map(({ currency, amount }) => ({
      currency: String(currency ?? ''),
      amount: Math.round(toNumber(amount) * 100) / 100,
    }))
    .filter(({ currency, amount }) => currency && amount !== 0);

/** Runs a statement with `$1` as the subject and `$2` as the current tenant. */
export async function queryOf(
  dataSource: DataSource | EntityManager,
  subjectId: string,
  sql: string,
  ...more: unknown[]
): Promise<Row[]> {
  return await dataSource.query(sql, [subjectId, getRequiredTenantId(), ...more]);
}

/** Counts rows that have a column `count`. Without a tenant, for accounts that are already checked. */
export async function countOf(runner: DataSource | EntityManager, sql: string, userId: string): Promise<number> {
  const [row] = await runner.query(sql, [userId]);

  return toNumber(row?.count);
}

/** Which references the documents of a customer in one table use. */
export async function listUsedReferencesOf(
  dataSource: DataSource,
  { table, condition }: { table: string; condition: string },
  userId: string,
  references: readonly CustomerReferenceValue[],
): Promise<CustomerReferenceValue[]> {
  const kinds = [...new Set(references.map(({ kind }) => kind))];

  if (kinds.length === 0) return [];

  return await dataSource.query(
    kinds
      .map((kind, index) => {
        const column = CUSTOMER_REFERENCE_COLUMN_BY_KIND[kind];

        return `SELECT DISTINCT '${kind}' AS kind, lower(${column}) AS value FROM ${table}
          WHERE user_id = $1 AND ${condition} AND lower(${column}) = ANY($${index + 2}::text[])`;
      })
      .join(' UNION ALL '),
    [
      userId,
      ...kinds.map((kind) =>
        references.filter((reference) => reference.kind === kind).map(({ value }) => value.toLocaleLowerCase('en')),
      ),
    ],
  );
}

/** `3 months`, `1 month`. */
export const plural = (count: number, singular: string): string => `${count} ${singular}${count === 1 ? '' : 's'}`;
