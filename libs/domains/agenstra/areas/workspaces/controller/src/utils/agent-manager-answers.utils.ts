import {
  AGENT_MANAGER_CALL_FAILED,
  type AgentManagerConnection,
  type AgentManagerFailure,
} from '@agenstra/workspaces-api';
import { BadRequestException, type HttpException, NotFoundException } from '@nestjs/common';

import { WORKSPACES_SETTINGS } from '../constants/workspaces.settings';

/** Address of the agent manager. `path` is what follows `/api`. */
export function urlOf({ endpoint }: Pick<AgentManagerConnection['client'], 'endpoint'>, path: string): string {
  return `${endpoint.replace(/\/$/, '')}/api${path}`;
}

/** What the user gets to see for a status from 400. Only 400 and 404 are passed on as they are. */
export function createAgentManagerError(
  status: number,
  message: string,
  { plainMessages = false }: { plainMessages?: boolean } = {},
): HttpException {
  if (status === 404) return new NotFoundException(message);

  return new BadRequestException(
    status === 400 || plainMessages ? message : `${AGENT_MANAGER_CALL_FAILED}: ${message}`,
  );
}

export function isTimeout({ code, message }: Pick<AgentManagerFailure, 'code' | 'message'>): boolean {
  return code === 'ECONNABORTED' || message?.includes('timeout') === true;
}

/** Time limit of calls that operators can change with `REQUEST_TIMEOUT`. It is read for each call. */
export function readRequestTimeout(fallback: number): number {
  return WORKSPACES_SETTINGS.values.requestTimeout ?? fallback;
}
