import { SEARCH_READ_SCOPE } from '@decabill/search-api';
import { defineDecabillArea } from '@forepath/decabill/backend/util-contributor-host';

import { SEARCH_SETTINGS } from './constants/search.settings';
import { QuickSearchController } from './controllers/quick-search.controller';
import { SEARCH_EVENTS } from './events/search.events';
import { QuickSearchRepository } from './repositories/quick-search.repository';
import { AddonPagesService } from './services/addon-pages.service';
import { QuickSearchService } from './services/quick-search.service';

/** The quick search of the console and of the MCP server, and how the search index of Decabill is set up. */
export default defineDecabillArea({
  key: 'search',
  settings: SEARCH_SETTINGS,
  scopes: [SEARCH_READ_SCOPE],
  events: SEARCH_EVENTS,
  controllers: [QuickSearchController],
  providers: [AddonPagesService, QuickSearchRepository, QuickSearchService],
});
