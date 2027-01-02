import {
  connectKnowledgeBoardSocket$,
  createKnowledgeNode$,
  createKnowledgeRelation$,
  deleteKnowledgeNode$,
  deleteKnowledgeRelation$,
  disconnectKnowledgeBoardSocket$,
  duplicateKnowledgeNode$,
  KnowledgeBoardSocketFacade,
  knowledgeBoardSocketReducer,
  KnowledgeFacade,
  knowledgeReducer,
  loadKnowledgeActivity$,
  loadKnowledgeRelations$,
  loadKnowledgeTree$,
  reloadActivityAfterWrite$,
  reloadRelationsAfterWrite$,
  reloadTreeAfterWrite$,
  restoreKnowledgeBoardSocketClient$,
  updateKnowledgeNode$,
  uploadKnowledgeTextFiles$,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { authGuard } from '@forepath/identity/frontend';
import { provideState } from '@ngrx/store';

import { ticketsRequireActiveClientGuard } from '../guards/tickets-require-active-client.guard';
import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `knowledge` adds to the console. */
export function createKnowledgeParts(): ConsoleParts {
  return {
    pages: [
      {
        path: 'knowledge/:clientId',
        canActivate: [authGuard, ticketsRequireActiveClientGuard],
        loadComponent: () =>
          import('../knowledge/knowledge-board/knowledge-board.component').then((m) => m.KnowledgeBoardComponent),
        title: $localize`:@@featureAgentConsole-knowledgeTitle:Knowledge :: Agenstra`,
      },
      {
        path: 'knowledge',
        canActivate: [authGuard, ticketsRequireActiveClientGuard],
        loadComponent: () =>
          import('../knowledge/knowledge-board/knowledge-board.component').then((m) => m.KnowledgeBoardComponent),
        title: $localize`:@@featureAgentConsole-knowledgeTitle:Knowledge :: Agenstra`,
      },
    ],
    providers: [
      KnowledgeBoardSocketFacade,
      KnowledgeFacade,
      provideState('knowledgeBoardSocket', knowledgeBoardSocketReducer),
      provideState('knowledge', knowledgeReducer),
    ],
    effects: {
      connectKnowledgeBoardSocket$,
      disconnectKnowledgeBoardSocket$,
      restoreKnowledgeBoardSocketClient$,
      loadKnowledgeTree$,
      loadKnowledgeRelations$,
      loadKnowledgeActivity$,
      createKnowledgeNode$,
      createKnowledgeRelation$,
      updateKnowledgeNode$,
      duplicateKnowledgeNode$,
      deleteKnowledgeNode$,
      deleteKnowledgeRelation$,
      uploadKnowledgeTextFiles$,
      reloadTreeAfterWrite$,
      reloadRelationsAfterWrite$,
      reloadActivityAfterWrite$,
    },
  };
}
