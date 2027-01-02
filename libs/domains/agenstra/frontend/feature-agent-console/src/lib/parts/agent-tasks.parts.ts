import {
  AgentTasksFacade,
  agentTasksReducer,
  createAgentTask$,
  deleteAgentTask$,
  loadAgentTaskRuns$,
  loadAgentTasks$,
  loadMoreAgentTaskRuns$,
  approveAgentTask$,
  runAgentTaskNow$,
  updateAgentTask$,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { authGuard } from '@forepath/identity/frontend';
import { provideState } from '@ngrx/store';

import { ticketsRequireActiveClientGuard } from '../guards/tickets-require-active-client.guard';
import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `agent-tasks` adds to the console. */
export function createAgentTasksParts(): ConsoleParts {
  return {
    pages: [
      {
        path: 'tasks/:clientId',
        canActivate: [authGuard, ticketsRequireActiveClientGuard],
        loadComponent: () =>
          import('../agent-tasks/agent-tasks-board/agent-tasks-board.component').then(
            (m) => m.AgentTasksBoardComponent,
          ),
        title: $localize`:@@featureAgentConsole-tasksTitle:Tasks :: Agenstra`,
      },
      {
        path: 'tasks',
        canActivate: [authGuard, ticketsRequireActiveClientGuard],
        loadComponent: () =>
          import('../agent-tasks/agent-tasks-board/agent-tasks-board.component').then(
            (m) => m.AgentTasksBoardComponent,
          ),
        title: $localize`:@@featureAgentConsole-tasksTitle:Tasks :: Agenstra`,
      },
    ],
    providers: [AgentTasksFacade, provideState('agentTasks', agentTasksReducer)],
    effects: {
      loadAgentTasks$,
      createAgentTask$,
      updateAgentTask$,
      deleteAgentTask$,
      approveAgentTask$,
      runAgentTaskNow$,
      loadAgentTaskRuns$,
      loadMoreAgentTaskRuns$,
    },
  };
}
