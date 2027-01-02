import {
  AgentGraphsFacade,
  agentGraphsReducer,
  expandAgentGraphNeighbors$,
  loadAgentGraphDocument$,
  loadAgentGraphNodeDetail$,
  loadAgentGraphOverview$,
  loadAgentGraphReferences$,
  loadAgentGraphStatus$,
  loadGlobalAgentGraph$,
  loadGlobalAgentGraphStatus$,
  loadWorkspaceAgentGraph$,
  pollAgentGraphStatusAfterRefresh$,
  refreshAgentGraph$,
  refreshWorkspaceGraphSnapshot$,
  searchAgentGraph$,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { authGuard } from '@forepath/identity/frontend';
import { provideState } from '@ngrx/store';

import { ticketsRequireActiveClientGuard } from '../guards/tickets-require-active-client.guard';
import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `graphs` adds to the console. */
export function createGraphsParts(): ConsoleParts {
  return {
    pages: [
      {
        path: 'graphs/:clientId',
        canActivate: [authGuard, ticketsRequireActiveClientGuard],
        loadComponent: () =>
          import('../graphs/agent-graphs-page/agent-graphs-page.component').then((m) => m.AgentGraphsPageComponent),
        title: $localize`:@@featureAgentConsole-graphsTitle:Graphs :: Agenstra`,
      },
      {
        path: 'graphs',
        canActivate: [authGuard, ticketsRequireActiveClientGuard],
        loadComponent: () =>
          import('../graphs/agent-graphs-page/agent-graphs-page.component').then((m) => m.AgentGraphsPageComponent),
        title: $localize`:@@featureAgentConsole-graphsTitle:Graphs :: Agenstra`,
      },
    ],
    providers: [AgentGraphsFacade, provideState('agentGraphs', agentGraphsReducer)],
    effects: {
      loadAgentGraphDocument$,
      loadWorkspaceAgentGraph$,
      loadGlobalAgentGraph$,
      expandAgentGraphNeighbors$,
      loadAgentGraphStatus$,
      loadAgentGraphOverview$,
      refreshAgentGraph$,
      pollAgentGraphStatusAfterRefresh$,
      loadAgentGraphNodeDetail$,
      searchAgentGraph$,
      loadAgentGraphReferences$,
      refreshWorkspaceGraphSnapshot$,
      loadGlobalAgentGraphStatus$,
    },
  };
}
