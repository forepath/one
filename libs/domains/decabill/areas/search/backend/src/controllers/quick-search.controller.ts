import { SEARCH_READ_SCOPE } from '@decabill/search-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { QUICK_SEARCH_AREAS, type QuickSearchArea } from '@forepath/decabill/backend/util-contributor-host';
import { getInternalMcpBlockedAreas, RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { BadRequestException, Controller, Get, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import type { QuickSearchResponseDto } from '../dto/quick-search.dto';
import { QuickSearchService } from '../services/quick-search.service';

/** Typing sends a request per pause; one search asks many lists. */
const SEARCH_THROTTLE = { default: { limit: 120, ttl: 60_000 } };

/**
 * Quick search of the console and of the MCP server. `search:read` only opens the route: which records an access token
 * finds is decided for every kind by the scope of its list route (see `maySearch`).
 */
@SignedIn()
@Controller('quick-search')
@RequireScopes(SEARCH_READ_SCOPE)
export class QuickSearchController {
  constructor(private readonly quickSearch: QuickSearchService) {}

  @Get()
  @Throttle(SEARCH_THROTTLE)
  async search(
    @Req() req: RequestWithUser,
    @Query('q') query?: string,
    @Query('area') area?: string,
  ): Promise<QuickSearchResponseDto> {
    if (area !== undefined && !QUICK_SEARCH_AREAS.includes(area as QuickSearchArea)) {
      throw new BadRequestException(`area must be one of: ${QUICK_SEARCH_AREAS.join(', ')}`);
    }

    const user = { ...getUserFromRequest(req), blockedAreas: getInternalMcpBlockedAreas(req) };

    return { items: await this.quickSearch.search(user, query, area as QuickSearchArea) };
  }
}
