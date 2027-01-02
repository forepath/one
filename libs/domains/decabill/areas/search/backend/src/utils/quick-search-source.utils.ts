import { domainToUnicode } from 'node:url';

import type { HostQuickSearchSource, QuickSearchSelection } from '@forepath/decabill/backend/util-contributor-host';

import { QUICK_SEARCH_ORDER } from '../constants/quick-search.constants';
import type { QuickSearchHitDto } from '../dto/quick-search.dto';
import type { QuickSearchRow, QuickSearchUser } from '../types/quick-search.types';

import { coversScopes } from './quick-search.utils';

export interface RankedHit {
  /** 0: a number, name or address equals the text, 1: the title starts with it, 2: it is somewhere in the record. */
  rank: number;
  hit: QuickSearchHitDto;
}

const positionOf = ({ area, type }: HostQuickSearchSource): number => {
  const position = QUICK_SEARCH_ORDER.indexOf(`${area} ${type}`);

  return position < 0 ? QUICK_SEARCH_ORDER.length : position;
};

/** Puts the sources into the order of the hits, whoever registered them first. */
export const inQuickSearchOrder = (sources: readonly HostQuickSearchSource[]): HostQuickSearchSource[] =>
  [...sources].sort((a, b) => positionOf(a) - positionOf(b));

/** Hits of a token carry nothing of records its scopes do not cover, such as no customer name without that scope. */
export function visibleFields({ select, related }: HostQuickSearchSource, user: QuickSearchUser): QuickSearchSelection {
  if (!related || coversScopes(user, [related.scope])) return select;

  return { ...select, ...Object.fromEntries(related.fields.map((field) => [field, undefined])) };
}

/** Empty for a row without an id or a title. */
export function toHits(source: HostQuickSearchSource, row: QuickSearchRow): RankedHit[] {
  const title = row.title?.trim();

  if (!row.id || !title) return [];

  return [
    {
      rank: Number(row.hitRank ?? 2),
      hit: {
        type: source.type,
        area: source.area,
        id: row.id,
        title: (source.domainNames && domainToUnicode(title)) || title,
        subtitle: row.subtitle?.trim() || null,
        number: row.number?.trim() || null,
        parentId: row.parentId ?? null,
        itemId: row.itemId ?? null,
        swarmId: row.swarmId ?? null,
        section: (row.section as QuickSearchHitDto['section']) ?? null,
      },
    },
  ];
}
