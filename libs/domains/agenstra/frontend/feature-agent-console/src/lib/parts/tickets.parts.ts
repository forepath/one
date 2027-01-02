import {
  addTicketComment$,
  approveTicketAutomation$,
  cancelTicketAutomationRun$,
  ClientAgentAutonomyFacade,
  clientAgentAutonomyReducer,
  connectTicketsBoardSocket$,
  createTicket$,
  deleteTicket$,
  disconnectTicketsBoardSocket$,
  loadClientAgentAutonomy$,
  loadTicketAutomation$,
  loadTicketAutomationRunDetail$,
  loadTicketAutomationRuns$,
  loadTickets$,
  migrateTicket$,
  openTicketDetail$,
  patchTicketAutomation$,
  refreshTicketDetailActivityAfterAutomation$,
  restoreTicketsBoardSocketClient$,
  TicketAutomationFacade,
  ticketAutomationReducer,
  TicketsBoardSocketFacade,
  ticketsBoardSocketReducer,
  TicketsFacade,
  ticketsReducer,
  unapproveTicketAutomation$,
  updateTicket$,
  upsertClientAgentAutonomy$,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { authGuard } from '@forepath/identity/frontend';
import { provideState } from '@ngrx/store';

import { ticketsRequireActiveClientGuard } from '../guards/tickets-require-active-client.guard';
import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `tickets` adds to the console. */
export function createTicketsParts(): ConsoleParts {
  return {
    pages: [
      {
        path: 'tickets/:clientId',
        canActivate: [authGuard, ticketsRequireActiveClientGuard],
        loadComponent: () =>
          import('../tickets/tickets-board/tickets-board.component').then((m) => m.TicketsBoardComponent),
        title: $localize`:@@featureAgentConsole-ticketsTitle:Tickets :: Agenstra`,
      },
      {
        path: 'tickets',
        canActivate: [authGuard, ticketsRequireActiveClientGuard],
        loadComponent: () =>
          import('../tickets/tickets-board/tickets-board.component').then((m) => m.TicketsBoardComponent),
        title: $localize`:@@featureAgentConsole-ticketsTitle:Tickets :: Agenstra`,
      },
    ],
    providers: [
      TicketsBoardSocketFacade,
      TicketsFacade,
      TicketAutomationFacade,
      ClientAgentAutonomyFacade,
      provideState('ticketsBoardSocket', ticketsBoardSocketReducer),
      provideState('tickets', ticketsReducer),
      provideState('ticketAutomation', ticketAutomationReducer),
      provideState('clientAgentAutonomy', clientAgentAutonomyReducer),
    ],
    effects: {
      loadClientAgentAutonomy$,
      connectTicketsBoardSocket$,
      disconnectTicketsBoardSocket$,
      restoreTicketsBoardSocketClient$,
      loadTickets$,
      openTicketDetail$,
      createTicket$,
      updateTicket$,
      migrateTicket$,
      deleteTicket$,
      addTicketComment$,
      loadTicketAutomation$,
      patchTicketAutomation$,
      refreshTicketDetailActivityAfterAutomation$,
      approveTicketAutomation$,
      unapproveTicketAutomation$,
      loadTicketAutomationRuns$,
      loadTicketAutomationRunDetail$,
      cancelTicketAutomationRun$,
      upsertClientAgentAutonomy$,
    },
  };
}
