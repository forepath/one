import { randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { io, type Socket } from 'socket.io-client';

import type { McpActionBinding, McpOperation, McpSocketBinding, McpSocketJoin } from '../catalog/mcp-catalog.types';
import { MCP_EVENT_MAX_EVENTS, MCP_MAX_TEXT_CHARS, MCP_MODULE_OPTIONS } from '../constants/mcp.constants';
import type { McpModuleOptions, McpPrincipal } from '../mcp-module.options';

import { INTERNAL_HOST, McpInternalConnectionService } from './internal-connection.service';
import { type McpCallResult, McpInputError } from './mcp-call.types';

const CONNECT_TIMEOUT_MS = 10_000;
/** `setClient` connects to the workspace's agent manager first. */
const JOIN_TIMEOUT_MS = 20_000;
/** Agent-side helpers (prompt enhancement, ticket text) run up to two minutes. */
const REPLY_TIMEOUT_MS = 150_000;
/** Actions without an answer only report errors: wait this long for one. */
const ERROR_GRACE_MS = 1_500;

export interface McpLiveEvent {
  event: string;
  receivedAt: string;
  payload: unknown;
}

export interface McpEventResult {
  events: McpLiveEvent[];
  timedOut: boolean;
}

/**
 * Sends websocket-only actions and collects live events through the product's own gateways. The gateways authenticate
 * the socket and filter every event by the token's scopes, as for any other machine client.
 */
@Injectable()
export class McpSocketDispatcher {
  constructor(
    private readonly connections: McpInternalConnectionService,
    @Inject(MCP_MODULE_OPTIONS) private readonly options: McpModuleOptions,
  ) {}

  /** Settles when the action is answered, even if nobody waits any more; an action not sent yet is not sent then. */
  async runAction(
    principal: McpPrincipal,
    action: McpActionBinding,
    body: Record<string, unknown>,
    abandoned?: AbortSignal,
  ): Promise<McpCallResult> {
    const payload = { ...body };
    const joins = prepareJoins(action.joins, payload);

    // Join parameters the action does not declare itself are not part of its payload.
    for (const name of action.joins.flatMap((join) => Object.keys(join.parameters))) {
      if (!Object.prototype.hasOwnProperty.call(action.payloadSchema?.['properties'] ?? {}, name)) {
        delete payload[name];
      }
    }

    return await this.withSocket(principal, action.socket, undefined, async (socket, signal) => {
      await this.join(socket, joins, signal);

      if (abandoned?.aborted) {
        throw new McpInputError('The request was cancelled.');
      }

      if (action.repliedBy) {
        payload['correlationId'] ??= randomUUID();
      }

      const reply = action.repliedBy
        ? waitFor(socket, action.repliedBy, REPLY_TIMEOUT_MS, signal, (data) => matchesReply(action, payload, data))
        : waitFor(socket, 'error', ERROR_GRACE_MS, signal).then(
            () => undefined,
            (error: unknown) => {
              if (error instanceof SocketTimeoutError) {
                return { accepted: true };
              }

              throw error;
            },
          );

      if (action.forwarded) {
        const { agentId, ...forwarded } = payload;

        socket.emit('forward', { event: action.event, agentId, payload: forwarded });
      } else {
        socket.emit(action.event, payload);
      }

      return { status: null, ok: true, data: await reply };
    });
  }

  /** Collect events of one socket until enough arrived or the time is up. */
  async waitForEvents(
    principal: McpPrincipal,
    operations: readonly McpOperation[],
    parameters: Record<string, unknown>,
    limits: { timeoutMs: number; maxEvents: number },
    callerSignal?: AbortSignal,
  ): Promise<McpEventResult> {
    const bindings = operations.map((operation) => operation.event).filter((item): item is McpSocketBinding => !!item);
    const sockets = new Set(bindings.map((binding) => binding.socket));

    if (sockets.size !== 1) {
      throw new McpInputError('Wait for events of one socket at a time (the part before the slash must be the same).');
    }

    const joins = prepareJoins(
      [...new Map(bindings.flatMap((binding) => binding.joins).map((join) => [join.event, join])).values()],
      parameters,
    );
    const maxEvents = Math.min(limits.maxEvents, MCP_EVENT_MAX_EVENTS);

    return await this.withSocket(principal, bindings[0].socket, callerSignal, async (socket, signal) => {
      const events: McpLiveEvent[] = [];
      let size = 0;
      let finish: () => void = () => undefined;
      const enough = new Promise<void>((resolve) => (finish = resolve));

      for (const { event } of bindings) {
        socket.on(event, (payload: unknown) => {
          size += JSON.stringify(payload ?? null).length;

          if (events.length < maxEvents && (size <= MCP_MAX_TEXT_CHARS / 2 || events.length === 0)) {
            events.push({ event, receivedAt: new Date().toISOString(), payload });
          }

          if (events.length >= maxEvents || size > MCP_MAX_TEXT_CHARS / 2) {
            finish();
          }
        });
      }

      await this.join(socket, joins, signal);

      const timedOut = await raceTimeout(enough, limits.timeoutMs, signal);

      return { events, timedOut };
    });
  }

  private async join(socket: Socket, joins: readonly PreparedJoin[], signal: AbortSignal | undefined): Promise<void> {
    for (const { join, payload } of joins) {
      // Joins without a confirmation still report failures on `error`, which the caller's wait picks up.
      const confirmed = join.confirmedBy ? waitFor(socket, join.confirmedBy, JOIN_TIMEOUT_MS, signal) : undefined;

      if (join.forwarded) {
        socket.emit('forward', { event: join.event, agentId: payload['agentId'], payload: {} });
      } else {
        socket.emit(join.event, payload);
      }

      await confirmed;
    }
  }

  private async withSocket<T>(
    principal: McpPrincipal,
    name: string,
    callerSignal: AbortSignal | undefined,
    run: (socket: Socket, signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const definition = this.options.sockets.find((item) => item.name === name);

    if (!definition) {
      throw new McpInputError(`Unknown socket ${name}`);
    }

    // Ends every wait of this exchange once it is over, however it ended.
    const finished = new AbortController();
    const signal = callerSignal ? AbortSignal.any([callerSignal, finished.signal]) : finished.signal;
    const headers = { Authorization: `Bearer ${principal.sessionToken}`, 'X-Tenant': principal.tenantId };
    const socket = io(`http://${INTERNAL_HOST}/${definition.namespace().replace(/^\/+/, '')}`, {
      transports: ['websocket'],
      agent: this.connections.createAgent(principal) as never,
      extraHeaders: headers,
      auth: headers,
      forceNew: true,
      reconnection: false,
      autoConnect: false,
    });
    // One failure channel for the whole exchange: gateway errors and lost connections end it at once.
    const failure = new Promise<never>((_resolve, reject) => {
      socket.on('connect_error', (error: Error) =>
        reject(new McpInputError(`Live connection refused: ${error.message}`)),
      );
      socket.on('error', (data: { message?: string } | undefined) =>
        reject(new McpInputError(data?.message ?? 'The live connection reported an error.')),
      );
      socket.on('disconnect', () => reject(new McpInputError('The live connection was closed.')));
    });

    failure.catch(() => undefined);

    try {
      const connected = waitFor(socket, 'connect', CONNECT_TIMEOUT_MS, signal);

      socket.connect();
      await Promise.race([connected, failure]);

      return await Promise.race([run(socket, signal), failure]);
    } finally {
      finished.abort();
      socket.removeAllListeners();
      socket.disconnect();
    }
  }
}

interface PreparedJoin {
  join: McpSocketJoin;
  payload: Record<string, string>;
}

class SocketTimeoutError extends McpInputError {}

function waitFor(
  socket: Socket,
  event: string,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  accept: (data: unknown) => boolean = () => true,
): Promise<unknown> {
  const result = new Promise<unknown>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      socket.off(event, onEvent);
      signal?.removeEventListener('abort', onAbort);
    };
    const onEvent = (data: unknown) => {
      if (accept(data)) {
        cleanup();
        resolve(data);
      }
    };
    const onAbort = () => {
      cleanup();
      reject(new McpInputError('The request was cancelled.'));
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new SocketTimeoutError(`No answer (${event}) within ${Math.round(timeoutMs / 1000)} seconds.`));
    }, timeoutMs);

    socket.on(event, onEvent);
    signal?.addEventListener('abort', onAbort, { once: true });
  });

  // The exchange may already have failed elsewhere when this one settles.
  result.catch(() => undefined);

  return result;
}

/** Whether the time ran out before `done` settled. */
async function raceTimeout(done: Promise<void>, timeoutMs: number, signal: AbortSignal | undefined): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(true), timeoutMs);
    onAbort = () => resolve(true);
    signal?.addEventListener('abort', onAbort, { once: true });
  });

  try {
    return await Promise.race([done.then(() => false), timeout]);
  } finally {
    clearTimeout(timer);

    if (onAbort) {
      signal?.removeEventListener('abort', onAbort);
    }
  }
}

/** Pick the fields of every join step from the caller's values; all of them are required. */
function prepareJoins(joins: readonly McpSocketJoin[], values: Record<string, unknown>): PreparedJoin[] {
  return joins.map((join) => ({
    join,
    payload: Object.fromEntries(
      Object.entries(join.parameters).map(([name, description]) => {
        const value = values[name];

        if (typeof value !== 'string' || value === '') {
          throw new McpInputError(`"${name}" is required: ${description}`);
        }

        return [name, value];
      }),
    ),
  }));
}

function matchesReply(action: McpActionBinding, payload: Record<string, unknown>, data: unknown): boolean {
  if (action.repliedBy === 'forwardAck') {
    return (data as { event?: string } | undefined)?.event === action.event;
  }

  const body =
    (data as { data?: { correlationId?: string } } | undefined)?.data ?? (data as { correlationId?: string });

  return body?.correlationId === undefined || body.correlationId === payload['correlationId'];
}
