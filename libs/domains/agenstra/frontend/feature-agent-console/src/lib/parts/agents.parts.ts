import {
  AgentsFacade,
  agentsReducer,
  createClientAgent$,
  deleteClientAgent$,
  loadClientAgent$,
  loadClientAgentCommandsFromConfig$,
  loadClientAgentModels$,
  refreshAgentCatalogsOnConfigSynced$,
  loadClientAgents$,
  loadMoreClientAgents$,
  loadClientAgentsRailPage$,
  reloadClientAgentsRailPage$,
  restartClientAgent$,
  startClientAgent$,
  StatsFacade,
  statsReducer,
  stopClientAgent$,
  updateClientAgent$,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { provideState } from '@ngrx/store';

import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `agents` adds to the console. */
export function createAgentsParts(): ConsoleParts {
  return {
    providers: [AgentsFacade, StatsFacade, provideState('agents', agentsReducer), provideState('stats', statsReducer)],
    effects: {
      loadClientAgents$,
      loadMoreClientAgents$,
      loadClientAgentsRailPage$,
      reloadClientAgentsRailPage$,
      loadClientAgent$,
      loadClientAgentModels$,
      refreshAgentCatalogsOnConfigSynced$,
      loadClientAgentCommandsFromConfig$,
      createClientAgent$,
      updateClientAgent$,
      deleteClientAgent$,
      startClientAgent$,
      stopClientAgent$,
      restartClientAgent$,
    },
  };
}
