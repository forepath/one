import {
  ChatPlansFacade,
  chatPlansReducer,
  loadChatPlan$,
  loadChatPlanActivity$,
  loadChatPlans$,
  reloadChatPlanActivityAfterUpdate$,
  updateChatPlan$,
  connectSocket$,
  createChatSession$,
  deleteChatSession$,
  disconnectSocket$,
  ChatSessionsFacade,
  chatSessionsReducer,
  ChatTimelineFacade,
  chatTimelineReducer,
  loadChatSessions$,
  reloadChatSessionsOnUnknownChat$,
  restoreAgentLogin$,
  routeForwardedEvents$,
  restoreClientContext$,
  ContainerSocketFacade,
  containerSocketReducer,
  syncTicketAutomationRunFromClientsChat$,
  syncTicketsFromClientsChatTicketUpsert$,
  updateChatSession$,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { authGuard } from '@forepath/identity/frontend';
import { provideState } from '@ngrx/store';

import { ticketsRequireActiveClientGuard } from '../guards/tickets-require-active-client.guard';
import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `chat` adds to the console. */
export function createChatParts(): ConsoleParts {
  return {
    pages: [
      {
        path: 'plans/:clientId',
        canActivate: [authGuard, ticketsRequireActiveClientGuard],
        loadComponent: () =>
          import('../chat-plans/chat-plans-board/chat-plans-board.component').then((m) => m.ChatPlansBoardComponent),
        title: $localize`:@@featureAgentConsole-plansTitle:Plans :: Agenstra`,
      },
      {
        path: 'plans',
        canActivate: [authGuard, ticketsRequireActiveClientGuard],
        loadComponent: () =>
          import('../chat-plans/chat-plans-board/chat-plans-board.component').then((m) => m.ChatPlansBoardComponent),
        title: $localize`:@@featureAgentConsole-plansTitle:Plans :: Agenstra`,
      },
    ],
    lastPages: [
      {
        path: 'clients',
        canActivate: [authGuard],
        title: $localize`:@@featureAgentConsole-managerTitle:Manager :: Agenstra`,
        children: [
          {
            path: '',
            loadComponent: () => import('../chat/chat.component').then((m) => m.AgentConsoleChatComponent),
            pathMatch: 'full',
          },
          {
            path: ':clientId',
            loadComponent: () => import('../chat/chat.component').then((m) => m.AgentConsoleChatComponent),
            pathMatch: 'full',
          },
          {
            path: ':clientId/agents/:agentId',
            loadComponent: () => import('../chat/chat.component').then((m) => m.AgentConsoleChatComponent),
            pathMatch: 'full',
          },
          {
            path: ':clientId/agents/:agentId/editor',
            loadComponent: () => import('../chat/chat.component').then((m) => m.AgentConsoleChatComponent),
            pathMatch: 'full',
          },
          {
            path: ':clientId/agents/:agentId/vnc',
            loadComponent: () => import('../chat/chat.component').then((m) => m.AgentConsoleChatComponent),
            pathMatch: 'full',
          },
        ],
      },
    ],
    providers: [
      ContainerSocketFacade,
      ChatTimelineFacade,
      ChatSessionsFacade,
      ChatPlansFacade,
      provideState('containerSocket', containerSocketReducer),
      provideState('chatSessions', chatSessionsReducer),
      provideState('chatTimeline', chatTimelineReducer),
      provideState('chatPlans', chatPlansReducer),
    ],
    effects: {
      connectSocket$,
      disconnectSocket$,
      restoreClientContext$,
      restoreAgentLogin$,
      routeForwardedEvents$,
      syncTicketAutomationRunFromClientsChat$,
      syncTicketsFromClientsChatTicketUpsert$,
      loadChatSessions$,
      reloadChatSessionsOnUnknownChat$,
      createChatSession$,
      updateChatSession$,
      deleteChatSession$,
      loadChatPlans$,
      loadChatPlan$,
      updateChatPlan$,
      loadChatPlanActivity$,
      reloadChatPlanActivityAfterUpdate$,
    },
  };
}
