import type { QuickSearchRecord } from '@decabill/search-api';
import type { QuickSearchPageArea, QuickSearchRecordKind } from '@forepath/decabill/frontend/util-contributor-host';
import type { FpcCommandGroup } from '@forepath/shared/frontend/ui-components';
import type { QuickSearchLink } from '@forepath/shared/frontend/util-contributor-ui';

import { QUICK_SEARCH_KIND_ORDER } from '../constants/quick-search.constants';
import type { QuickSearchPage } from '../types/quick-search-page.types';

import { normalizeSearchText } from './quick-search-text.utils';

type BadgeOf = (area: QuickSearchPageArea) => string | null;

const positionOf = (type: string): number => {
  const position = QUICK_SEARCH_KIND_ORDER.indexOf(type);

  return position < 0 ? QUICK_SEARCH_KIND_ORDER.length : position;
};

export const inKindOrder = (
  kinds: Readonly<Record<string, QuickSearchRecordKind>>,
): [string, QuickSearchRecordKind][] => Object.entries(kinds).sort(([a], [b]) => positionOf(a) - positionOf(b));

export const toPageGroup = (
  pages: readonly QuickSearchPage[],
  label: string,
  badgeOf: BadgeOf,
): FpcCommandGroup<QuickSearchLink> => ({
  id: 'pages',
  label,
  items: pages.map((page) => ({
    id: page.path,
    label: page.label,
    hint: page.hint,
    icon: page.icon,
    badge: badgeOf(page.area),
    data: { commands: [page.path] },
  })),
});

/** One group per kind, those with an exact hit first. Records of an unknown kind (newer API) are left out. */
export function toRecordGroups(
  kinds: readonly [string, QuickSearchRecordKind][],
  records: readonly QuickSearchRecord[],
  query: string,
  ownArea: QuickSearchRecord['area'],
  badgeOf: BadgeOf,
): FpcCommandGroup<QuickSearchLink>[] {
  const text = normalizeSearchText(query);
  const isExact = ({ title, number, subtitle }: QuickSearchRecord): boolean =>
    [title, number, subtitle].some((value) => value !== null && normalizeSearchText(value) === text);
  // Exact name or number first, then the own area, then the order of the answer (best match first).
  const rank = (record: QuickSearchRecord): number => (isExact(record) ? 0 : 2) + Number(record.area !== ownArea);

  return kinds
    .map(([type, kind]) => {
      const hits = records.filter((record) => record.type === type).sort((a, b) => rank(a) - rank(b));

      return {
        exact: hits.some(isExact),
        group: {
          id: type,
          label: kind.label,
          items: hits.map((record) => ({
            id: `${record.area}-${record.id}`,
            label: record.title,
            hint: record.subtitle ?? (record.number !== record.title ? record.number : null),
            icon: kind.icon,
            badge: badgeOf(record.area === 'admin' ? 'admin' : 'user'),
            data: kind.link(record),
          })),
        },
      };
    })
    .sort((a, b) => Number(b.exact) - Number(a.exact))
    .map(({ group }) => group);
}
