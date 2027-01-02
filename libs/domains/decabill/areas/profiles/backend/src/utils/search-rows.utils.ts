import type { SearchPage } from '@forepath/search-index-api';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

/** One page of a tenant for the search index, always in the same order. */
export const pageOfTenant = <Row extends ObjectLiteral>(
  query: SelectQueryBuilder<Row>,
  tenantColumn: string,
  { tenantId, offset, limit }: SearchPage,
): SelectQueryBuilder<Row> =>
  query
    .where(`${tenantColumn} = :tenantId`, { tenantId })
    .orderBy(`${query.alias}.createdAt`, 'ASC')
    .skip(offset)
    .take(limit);
