import { AGENT_MANAGER, WORKSPACES } from '@agenstra/workspaces-api';
import { AuthenticationType, type ClientEntity, OidcClientCredentialsService } from '@forepath/identity/backend';
import { HttpException, Logger, type Provider, type Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AxiosRequestConfig } from 'axios';

import { AgentManagerClient } from '../clients/agent-manager.client';
import { WORKSPACES_SETTINGS } from '../constants/workspaces.settings';
import { ClientsRepository } from '../repositories/clients.repository';

export { AgentManagerClient } from '../clients/agent-manager.client';
export { ClientAgentMembershipAccess } from '../guards/client-agent-membership.access';
export { AgentManagerSocketsService } from '../services/agent-manager-sockets.service';
export { ClientAgentMembershipService } from '../services/client-agent-membership.service';

/** The real client for agent managers. It reads the workspaces from what the test provides as `WORKSPACES`. */
export const AGENT_MANAGER_PROVIDERS: Provider[] = [
  AgentManagerClient,
  { provide: AGENT_MANAGER, useExisting: AgentManagerClient },
  { provide: ClientsRepository, useExisting: WORKSPACES },
];

type Send = (config: AxiosRequestConfig) => Promise<unknown>;

/** Everything that an agent manager can answer, and the ways in which a call can fail without an answer. */
const SITUATIONS: readonly (readonly [string, Send])[] = [
  ['200', async () => ({ status: 200, data: { value: 1 }, headers: {} })],
  ['400', async () => answer(400, { message: 'm400' })],
  [
    '400 of the isolation',
    async () =>
      answer(400, { message: 'no runtime', code: 'E_ISOLATION_RUNTIME_FAILED', isolationLevel: 'gvisor', secret: 'x' }),
  ],
  ['401', async () => answer(401, { message: 'm401' })],
  ['404', async () => answer(404, { message: 'm404' })],
  ['409', async () => answer(409, { message: 'm409' })],
  ['416', async () => answer(416, { message: 'm416' })],
  ['422 without a message', async () => answer(422, {})],
  ['thrown 400', async () => Promise.reject(failure({ response: answer(400, { message: 'm400' }) }))],
  ['thrown 404', async () => Promise.reject(failure({ response: answer(404, { message: 'm404' }) }))],
  ['thrown 409', async () => Promise.reject(failure({ response: answer(409, { message: 'm409' }) }))],
  ['thrown 500', async () => Promise.reject(failure({ response: answer(500, { message: 'm500' }) }))],
  ['thrown 503 without a message', async () => Promise.reject(failure({ response: answer(503, '<html>') }))],
  ['no connection', async () => Promise.reject(failure({ request: {}, message: 'ECONNREFUSED' }))],
  ['too slow', async () => Promise.reject(failure({ request: {}, message: 'timeout of 5ms', code: 'ECONNABORTED' }))],
  ['never sent', async () => Promise.reject(failure({ message: 'Invalid URL' }))],
  ['without a reason', async () => Promise.reject(failure({ message: '' }))],
];

export function createWorkspace(changes: Partial<ClientEntity> = {}): ClientEntity {
  return {
    id: 'c1',
    endpoint: 'https://manager.test/',
    authenticationType: AuthenticationType.API_KEY,
    apiKey: 'key',
    ...changes,
  } as ClientEntity;
}

/** Builds a proxy whose workspace is `workspace`. What it needs besides the sign-in is replaced by empty functions. */
export async function createManagerProxy<T>(
  proxy: Type<T>,
  workspace: Partial<ClientEntity> = {},
  noop: (...args: unknown[]) => unknown = () => undefined,
): Promise<T> {
  const client = createWorkspace(workspace);
  const module = await Test.createTestingModule({
    providers: [
      proxy,
      WORKSPACES_SETTINGS.provider,
      ...AGENT_MANAGER_PROVIDERS,
      { provide: WORKSPACES, useValue: { getById: async () => client } },
      { provide: OidcClientCredentialsService, useValue: { getAccessToken: async () => 'token' } },
    ],
  })
    .useMocker(() => new Proxy({}, { get: (_target, name) => (name === 'then' ? undefined : noop) }))
    .compile();

  return module.get(proxy);
}

/** What the caller gets, and which lines are logged, for everything that an agent manager can answer. */
export async function recordAnswers(
  request: { mockImplementation(send: Send): unknown },
  call: () => Promise<unknown>,
): Promise<Record<string, string[]>> {
  const record: Record<string, string[]> = {};

  for (const [name, send] of SITUATIONS) {
    request.mockImplementation(send);
    record[name] = await recordOutcome(call);
  }

  return record;
}

/** The requests that the calls send, as they are handed to axios. */
export async function recordRequests(
  request: { mockImplementation(send: Send): unknown },
  calls: Record<string, () => Promise<unknown>>,
  data: unknown = {},
): Promise<Record<string, unknown>> {
  const record: Record<string, unknown> = {};

  for (const [name, call] of Object.entries(calls)) {
    const sent: unknown[] = [];

    request.mockImplementation(async (config) => {
      sent.push(describeRequest(config));

      return { status: 200, data, headers: {} };
    });
    await call();
    record[name] = sent.length === 1 ? sent[0] : sent;
  }

  return record;
}

/** The result, the error or the log lines of one call. */
export async function recordOutcome(call: () => Promise<unknown>): Promise<string[]> {
  const lines: string[] = [];
  const original = { debug: Logger.prototype.debug, warn: Logger.prototype.warn, error: Logger.prototype.error };

  for (const level of ['debug', 'warn', 'error'] as const) {
    Logger.prototype[level] = (message: unknown) => void lines.push(`${level}: ${message}`);
  }

  try {
    const result = await call();

    return [`returns ${JSON.stringify(result)}`, ...lines];
  } catch (error) {
    const body = error instanceof HttpException ? JSON.stringify(error.getResponse()) : (error as Error).message;

    return [`throws ${(error as Error).constructor.name} ${body}`, ...lines];
  } finally {
    Object.assign(Logger.prototype, original);
  }
}

function describeRequest({ method, url, httpsAgent, validateStatus, ...config }: AxiosRequestConfig): string {
  const tls = (httpsAgent as { options?: { rejectUnauthorized?: boolean } } | undefined)?.options;
  const accepted = [200, 404, 499, 500].filter((status) => validateStatus?.(status));
  const rest = Object.entries(config)
    .filter(([, value]) => value !== undefined)
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([key, value]) => `${key} ${Buffer.isBuffer(value) ? `<${value.toString()}>` : JSON.stringify(value)}`);

  return [`${method} ${url}`, ...rest, `tls ${tls?.rejectUnauthorized}`, `answers ${accepted.join(' ')}`].join(', ');
}

function answer(status: number, data: unknown): { status: number; data: unknown; headers: Record<string, string> } {
  return { status, data, headers: { 'content-type': 'application/json' } };
}

function failure(parts: Record<string, unknown>): Error {
  return Object.assign(new Error('Request failed with status code'), parts);
}
