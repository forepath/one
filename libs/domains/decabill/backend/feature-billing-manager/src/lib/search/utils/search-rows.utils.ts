import { UserEntity } from '@forepath/identity/backend';
import type { SearchDocument, SearchIndexSource, SearchKind, SearchPage } from '@forepath/search-index-api';
import type { DataSource, ObjectLiteral, SelectQueryBuilder } from 'typeorm';

type SourceOf<T> = new () => T;

/** Source for records that carry their tenant themselves. */
export function tenantIndexSource<T extends ObjectLiteral>(
  dataSource: DataSource,
  kind: SearchKind,
  entity: SourceOf<T>,
  toDocument: (row: T) => SearchDocument,
): SearchIndexSource {
  return {
    kind,
    listDocuments: async ({ tenantId, offset, limit }) => {
      const rows = await dataSource.getRepository(entity).find({
        where: { tenantId } as never,
        order: { createdAt: 'ASC' } as never,
        skip: offset,
        take: limit,
      });

      return rows.map((row) => toDocument(row));
    },
  };
}

/** Limits records to the customers of the tenant. `user` is their account. */
export const ofCustomersInTenant = <T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  ownerColumn: string,
  { tenantId, offset, limit }: SearchPage,
): SelectQueryBuilder<T> =>
  qb
    .innerJoin(UserEntity, 'user', `user.id = ${ownerColumn}`)
    .where('user.tenant_id = :tenantId', { tenantId })
    .orderBy(`${qb.alias}.createdAt`, 'ASC')
    .skip(offset)
    .take(limit);

/** Rows with the email address of their customer, which is in another table. */
export async function listWithUserEmail<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
): Promise<{ row: T; userEmail?: string }[]> {
  const { entities, raw } = await qb.addSelect('user.email', 'userEmail').getRawAndEntities<{ userEmail?: string }>();

  return entities.map((row, index) => ({ row, userEmail: raw[index]?.userEmail }));
}
