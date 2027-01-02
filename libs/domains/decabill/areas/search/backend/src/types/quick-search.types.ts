import type { UserInfoFromRequest } from '@forepath/shared/backend/util-access';

export type QuickSearchUser = UserInfoFromRequest & {
  /** Resources of scopes that an administrator switched off for MCP. Their records are left out. */
  blockedAreas?: readonly string[];
};

/** One row of a source, with the fields a hit may show. */
export type QuickSearchRow = Record<
  'id' | 'title' | 'subtitle' | 'number' | 'parentId' | 'itemId' | 'swarmId' | 'section',
  string | null | undefined
> & { hitRank?: number | string };
