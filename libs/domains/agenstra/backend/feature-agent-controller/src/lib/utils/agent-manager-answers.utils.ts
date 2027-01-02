import type { ClientEntity } from '@forepath/identity/backend';
import { BadRequestException, type HttpException, NotFoundException } from '@nestjs/common';
import type { AxiosError } from 'axios';

import { AGENT_MANAGER_CALL_FAILED } from '../constants/agent-manager.constants';

/** Address of the agent manager. `path` is what follows `/api`. */
export function urlOf({ endpoint }: Pick<ClientEntity, 'endpoint'>, path: string): string {
  return `${endpoint.replace(/\/$/, '')}/api${path}`;
}

export function messageOf(data: unknown): string | undefined {
  return (data as { message?: string } | null | undefined)?.message;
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

export function isTimeout({ code, message }: Pick<AxiosError, 'code' | 'message'>): boolean {
  return code === 'ECONNABORTED' || message?.includes('timeout') === true;
}

/** Time limit of calls that operators can change with `REQUEST_TIMEOUT`. It is read for each call. */
export function readRequestTimeout(fallback: number): number {
  return process.env.REQUEST_TIMEOUT ? parseInt(process.env.REQUEST_TIMEOUT, 10) : fallback;
}
