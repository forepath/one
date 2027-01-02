import type { AgentTerminalCallbacks } from '@forepath/agenstra/backend/util-contributor-host';

export interface OpenCodePtyInfo {
  id: string;
  title?: string;
  command?: string;
  status?: string;
}

export interface PtyTicketConnectToken {
  ticket: string;
  expires_in?: number;
}

export interface ActivePtySession {
  ptyID: string;
  agentId: string;
  containerId: string;
  authorization: string;
  baseUrl: string;
  ws: WebSocket;
  callbacks: AgentTerminalCallbacks;
  closedNotified: boolean;
}
