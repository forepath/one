import {
  WorkspaceSearchFacade,
  workspaceSearchReducer,
  loadWorkspaceIndexStatus$,
  searchWorkspace$,
  reindexWorkspace$,
  reindexWorkspaceRefreshStatus$,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { provideState } from '@ngrx/store';

import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `search` adds to the console. */
export function createSearchParts(): ConsoleParts {
  return {
    providers: [WorkspaceSearchFacade, provideState('workspaceSearch', workspaceSearchReducer)],
    effects: {
      loadWorkspaceIndexStatus$,
      searchWorkspace$,
      reindexWorkspace$,
      reindexWorkspaceRefreshStatus$,
    },
  };
}
