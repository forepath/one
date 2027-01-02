import type { ProfileKind, TrustScoreFactor, TrustScoreSubject } from '@decabill/profiles-api';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

export const inTenant = async <T>(run: () => Promise<T>): Promise<T> => await runWithTenantId('acme', run);

export const subjectOf = (kind: ProfileKind): TrustScoreSubject => ({
  kind,
  profileId: 'p1',
  userId: kind === 'supplier' ? null : 'u1',
});

export const pointsOf = (factors: readonly TrustScoreFactor[]): Record<string, number> =>
  Object.fromEntries(factors.map(({ id, points }) => [id, points]));

/**
 * Rows by the first table of a statement. Statements that only sum amounts answer with `<table> amounts`, those of a
 * year with `<table> year`, and those per month with `<table> months`.
 */
export const rowsByTable =
  (rows: Record<string, unknown[]>) =>
  async (sql: string): Promise<unknown[]> => {
    const [, table = ''] = /FROM (billing_\w+)/.exec(sql) ?? [];
    const kind = /interval '12 months'\s+GROUP BY currency/.test(sql)
      ? ' year'
      : /^SELECT currency/.test(sql)
        ? ' amounts'
        : /^SELECT to_char\(date_trunc\('month'/.test(sql)
          ? ' months'
          : '';

    return rows[table + kind] ?? [];
  };
