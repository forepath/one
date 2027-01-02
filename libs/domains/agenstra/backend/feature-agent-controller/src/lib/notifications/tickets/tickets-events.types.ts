import type { TICKET_EVENTS, TICKET_AUTOMATION_RUN_EVENTS, AUTONOMY_EVENTS } from './tickets-events.constants';

export type TicketEventType = (typeof TICKET_EVENTS)[number];
export type TicketAutomationRunEventType = (typeof TICKET_AUTOMATION_RUN_EVENTS)[number];
export type AutonomyEventType = (typeof AUTONOMY_EVENTS)[number];

export interface AutonomyChange {
  clientId: string;
  agentId: string;
  enabled: boolean;
  /** Names of the settings, never their values. */
  changed: string[];
  updatedByUserId?: string | null;
}
