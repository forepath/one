import { Injectable } from '@nestjs/common';

import type { AtlassianRequestContext } from '../types/atlassian-auth.types';
import type { AtlassianSearchResult, ConfluencePage } from '../types/atlassian-items.types';
import {
  atlassianFetchJson,
  confluenceContentSearchUrlsEquivalent,
  resolveConfluencePaginationUrl,
} from '../utils/atlassian-rest.utils';

const PAGE_SIZE = 100;

/** Reads pages of Confluence. */
@Injectable()
export class ConfluenceClient {
  /** `budget` is how many pages one run imports. Far more are read, because many of them have not changed. */
  async listPages(
    { confluenceApiBase, confluenceOriginBase, authorizationHeader }: AtlassianRequestContext,
    cql: string,
    budget: number,
  ): Promise<AtlassianSearchResult<ConfluencePage>> {
    const searchParams = new URLSearchParams();

    searchParams.set('cql', cql);
    searchParams.set('limit', String(PAGE_SIZE));
    searchParams.set('expand', 'body.storage,body.view,ancestors,version');

    const maxRawResults = Math.min(5000, Math.max(100, budget * 40));
    const maxPages = Math.min(5000, Math.max(1, Math.ceil(maxRawResults / PAGE_SIZE)));
    let fetchTruncated = false;
    let nextUrl: string | null = `${confluenceApiBase}/rest/api/content/search?${searchParams.toString()}`;
    const results: ConfluencePage[] = [];

    for (let pageIdx = 0; nextUrl; pageIdx++) {
      if (pageIdx >= maxPages) {
        fetchTruncated = true;
        break;
      }

      const current = nextUrl;
      const res = await atlassianFetchJson(current, { method: 'GET', headers: { Authorization: authorizationHeader } });

      if (!res.ok) {
        return { errorMessage: `Confluence search HTTP ${res.status}` };
      }

      const body = res.json as {
        results?: ConfluencePage[];
        size?: number;
        limit?: number;
        _links?: { next?: string };
      };

      results.push(...(body.results ?? []));

      const relNext = body._links?.next;

      if (results.length >= maxRawResults) {
        if (relNext) {
          fetchTruncated = true;
        }

        break;
      }

      if (!relNext) {
        break;
      }

      const resolvedNext = resolveConfluencePaginationUrl(confluenceOriginBase, confluenceApiBase, relNext);

      if (confluenceContentSearchUrlsEquivalent(resolvedNext, current)) {
        break;
      }

      nextUrl = resolvedNext;
    }

    return { items: results, truncated: fetchTruncated };
  }
}
