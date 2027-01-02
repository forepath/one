import type { HostQuickSearchSource, QuickSearchSelection } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';
import { DataSource, type ObjectLiteral, type SelectQueryBuilder } from 'typeorm';

import { QUICK_SEARCH_HITS_PER_GROUP } from '../constants/quick-search.constants';
import type { QuickSearchRow } from '../types/quick-search.types';
import { isAddressLike, literalLikePattern, quickSearchWords, wordForms } from '../utils/quick-search.utils';

/** What a hit may show besides its id and title. */
const OPTIONAL_FIELDS = ['subtitle', 'number', 'parentId', 'itemId', 'swarmId', 'section'] as const;

/**
 * Reads the records of a source. The source brings the conditions for tenant, owner and visibility. The text and the ids
 * from the search index only narrow them.
 */
@Injectable()
export class QuickSearchRepository {
  constructor(private readonly dataSource: DataSource) {}

  async listRows(
    source: HostQuickSearchSource,
    select: QuickSearchSelection,
    query: string,
    { userId, ids }: { userId?: string; ids: string[] | null },
  ): Promise<QuickSearchRow[]> {
    const qb = source.scoped({ dataSource: this.dataSource, userId });

    qb.select(select.id, 'id').addSelect(select.title, 'title');

    for (const field of OPTIONAL_FIELDS) qb.addSelect(select[field] ?? 'NULL', field);

    if (ids && source.index) qb.andWhere(`${source.index.idColumn} IN (:...quickSearchIds)`, { quickSearchIds: ids });
    else this.addWords(qb, source, query);

    const text = wordForms(query, source.domainNames).at(-1) ?? query;
    const equal = [...source.columns, ...(source.addresses ?? [])]
      .map((column) => `LOWER(${column}) = :quickSearchExact`)
      .join(' OR ');

    return await qb
      .addSelect(`CASE WHEN ${equal} THEN 0 WHEN ${select.title} ILIKE :quickSearchStart THEN 1 ELSE 2 END`, 'hitRank')
      .orderBy('"hitRank"', 'ASC')
      .addOrderBy(source.orderBy, 'DESC')
      .setParameters({
        quickSearchExact: text.toLowerCase(),
        quickSearchStart: literalLikePattern(text, 'start'),
      })
      .limit(QUICK_SEARCH_HITS_PER_GROUP)
      .getRawMany<QuickSearchRow>();
  }

  /** Every word has to be somewhere in the record. */
  private addWords(qb: SelectQueryBuilder<ObjectLiteral>, source: HostQuickSearchSource, query: string): void {
    quickSearchWords(query).forEach((word, position) => {
      const columns = [...source.columns, ...(isAddressLike(word) ? (source.addresses ?? []) : [])];
      const forms = wordForms(word, source.domainNames).map((form, index) => ({
        parameter: `quickSearchWord${position}_${index}`,
        form,
      }));
      const matches = forms.flatMap(({ parameter }) => columns.map((column) => `(${column}) ILIKE :${parameter}`));

      qb.andWhere(
        `(${matches.join(' OR ')})`,
        Object.fromEntries(forms.map(({ parameter, form }) => [parameter, literalLikePattern(form)])),
      );
    });
  }
}
