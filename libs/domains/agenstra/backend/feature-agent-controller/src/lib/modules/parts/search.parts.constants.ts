import { ClientsWorkspaceSearchController } from '../../controllers/clients-workspace-search.controller';
import { WorkspaceSearchIndexService } from '../../search/workspace-search-index.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `search` adds to the module. */
export const SEARCH_PARTS: ModuleParts = {
  controllers: [ClientsWorkspaceSearchController],
  providers: [WorkspaceSearchIndexService],
};
