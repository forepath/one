import { checkDecabillRegistrations } from '@forepath/decabill/backend';
import { quickSearch, type QuickSearchSource } from '@forepath/decabill/backend/util-contributor-host';
import { runWithTenantId } from '@forepath/shared/backend';
import type { Type } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { CONTRIBUTORS } from './contributors';
import { typeormConfig } from './typeorm.config';

const USER = 'aaaaaaaa-0000-4000-8000-000000000001';

describe('the quick search of contributors', () => {
  const set = checkDecabillRegistrations(CONTRIBUTORS);
  const sources = set.contributions(quickSearch).map(({ value }) => value);
  let dataSource: DataSource;

  /** The query with its parameters in place. Only the metadata of the tables is built, there is no server. */
  const readSql = ({ scoped }: QuickSearchSource): string => {
    const [sql, parameters] = runWithTenantId('tenant-a', () => scoped({ dataSource, userId: USER }))
      .select('1')
      .getQueryAndParameters();

    return sql.replace(/\$(\d+)/g, (_, position: string) => `'${String(parameters[Number(position) - 1])}'`);
  };

  beforeAll(async () => {
    const own = typeormConfig.entities as Type<unknown>[];

    dataSource = new DataSource({ type: 'postgres', entities: [...new Set([...own, ...set.entities])] });
    await (dataSource as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas();
  });

  it('is limited to the tenant', () => {
    expect(sources.length).toBeGreaterThan(0);

    for (const source of sources)
      expect([source.type, readSql(source)]).toEqual([source.type, expect.stringMatching(/tenant_id"? = 'tenant-a'/)]);
  });

  it('shows customers only records that belong to them or to everybody', () => {
    for (const source of sources.filter(({ area }) => area === 'customer')) {
      expect([source.type, readSql(source)]).toEqual([
        source.type,
        expect.stringMatching(new RegExp(`user_id"? = '${USER}'`)),
      ]);
    }
  });

  it('shows presets of the operator, but none of other customers', () => {
    const presets = sources.find(({ area, type }) => area === 'customer' && type === 'alert-manager.preset');

    expect(presets && readSql(presets)).toMatch(new RegExp(`user_id"? = '${USER}' OR [^)]*user_id"? IS NULL`));
  });

  it('needs a scope for every kind and reads no internal text for customers', () => {
    expect(sources.filter(({ scopes }) => scopes.length === 0)).toEqual([]);

    for (const { area, type, select, columns } of sources.filter((source) => source.area === 'customer')) {
      const fields = [...Object.values(select), ...columns].join(' ').replace("'login_email'", '');

      expect([area, type, fields]).toEqual([
        area,
        type,
        expect.not.stringMatching(
          /email|description|content|failure_reason|config_snapshot|credentials|auth_code|user_values/i,
        ),
      ]);
    }
  });
});
