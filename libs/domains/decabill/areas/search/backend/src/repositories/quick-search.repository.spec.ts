import type { HostQuickSearchSource } from '@forepath/decabill/backend/util-contributor-host';
import { DataSource, EntitySchema, type ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import { QuickSearchRepository } from './quick-search.repository';

const Shop = new EntitySchema({
  name: 'Shop',
  tableName: 'shops',
  columns: { id: { type: String, primary: true }, name: { type: String }, owner: { type: String } },
});
const source: HostQuickSearchSource = {
  type: 'shops',
  area: 'customer',
  scopes: [],
  scoped: ({ dataSource, userId }) =>
    dataSource.getRepository(Shop).createQueryBuilder('shop').where('shop.owner = :userId', { userId }),
  select: { id: 'shop.id', title: 'shop.name' },
  columns: ['shop.name'],
  addresses: ['shop.host'],
  orderBy: 'shop.name',
  index: { entityType: 'shops', idColumn: 'shop.id', fields: ['name'] },
};

describe('QuickSearchRepository', () => {
  const dataSource = new DataSource({ type: 'postgres', entities: [Shop] });
  const repository = new QuickSearchRepository(dataSource);
  let asked: [string, unknown[]];

  // Real SQL without a server: only the metadata is built.
  beforeAll(async () => await (dataSource as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas());

  beforeEach(() => {
    jest.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(async function (
      this: SelectQueryBuilder<ObjectLiteral>,
    ) {
      asked = this.getQueryAndParameters() as typeof asked;

      return [];
    });
  });

  afterEach(() => jest.restoreAllMocks());

  const listRows = async (query: string, ids: string[] | null = null, more = {}): Promise<string> => {
    await repository.listRows({ ...source, ...more }, source.select, query, { userId: 'u-1', ids });

    return asked[0];
  };

  it('looks for every word, puts equal texts first and limits the group', async () => {
    await expect(listRows('web 100%')).resolves.toMatchInlineSnapshot(
      `"SELECT "shop"."id" AS "id", "shop"."name" AS "title", NULL AS "subtitle", NULL AS "number", NULL AS "parentId", NULL AS "itemId", NULL AS "swarmId", NULL AS "section", CASE WHEN LOWER("shop"."name") = $1 OR LOWER(shop.host) = $1 THEN 0 WHEN "shop"."name" ILIKE $2 THEN 1 ELSE 2 END AS "hitRank" FROM "shops" "shop" WHERE "shop"."owner" = $3 AND (("shop"."name") ILIKE $4) AND (("shop"."name") ILIKE $5) ORDER BY "hitRank" ASC, "shop"."name" DESC LIMIT 5"`,
    );
    expect(asked[1]).toMatchInlineSnapshot(`
      [
        "web 100%",
        "web 100\\%%",
        "u-1",
        "%web%",
        "%100\\%%",
      ]
    `);
  });

  it('reads proposed ids with the same conditions', async () => {
    await expect(listRows('web', ['s-1', 's-2'])).resolves.toMatchInlineSnapshot(
      `"SELECT "shop"."id" AS "id", "shop"."name" AS "title", NULL AS "subtitle", NULL AS "number", NULL AS "parentId", NULL AS "itemId", NULL AS "swarmId", NULL AS "section", CASE WHEN LOWER("shop"."name") = $1 OR LOWER(shop.host) = $1 THEN 0 WHEN "shop"."name" ILIKE $2 THEN 1 ELSE 2 END AS "hitRank" FROM "shops" "shop" WHERE "shop"."owner" = $3 AND "shop"."id" IN ($4, $5) ORDER BY "hitRank" ASC, "shop"."name" DESC LIMIT 5"`,
    );
    expect(asked[1]).toEqual(expect.arrayContaining(['u-1', 's-1', 's-2']));
  });

  it('looks through addresses only for text that is one', async () => {
    await expect(listRows('com')).resolves.not.toContain('shop.host) ILIKE');
    await expect(listRows('10.0.0')).resolves.toContain('(shop.host) ILIKE');
  });

  it('finds international domain names by both spellings', async () => {
    await listRows('Müller.de', null, { domainNames: true });

    expect(asked[1]).toEqual(expect.arrayContaining(['%Müller.de%', '%xn--mller-kva.de%']));
  });

  it('sends the text only as a parameter', async () => {
    await expect(listRows("x' OR 1=1 --")).resolves.not.toContain('1=1');
  });
});
