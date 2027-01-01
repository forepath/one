import { Agent } from 'node:http';
import { duplexPair, type Duplex } from 'node:stream';

import { markInternalMcpConnection } from '@forepath/identity/backend';
import { Injectable } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

import type { McpPrincipal } from '../mcp-module.options';

/** Host header of in-memory requests (never resolved or connected to). */
export const INTERNAL_HOST = 'mcp.internal';

/**
 * Connects the MCP server to the API of its own process without the network: both ends of an in-memory stream, one of
 * them handed to the running HTTP server as a new connection. Every middleware, guard, pipe, filter and rate limit of
 * the API therefore applies exactly as for a request from outside, including websocket gateways.
 */
@Injectable()
export class McpInternalConnectionService {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  /** HTTP agent whose connections end in this process's API, on behalf of the given user. */
  createAgent(principal: McpPrincipal): Agent {
    const agent = new Agent({ keepAlive: false });

    (agent as unknown as { createConnection: () => Duplex }).createConnection = () => this.connect(principal);

    return agent;
  }

  private connect(principal: McpPrincipal): Duplex {
    const [client, server] = duplexPair();

    // Same address as the original request: address based limits and audit logs keep working.
    Object.defineProperty(server, 'remoteAddress', { value: principal.clientAddress });
    markInternalMcpConnection(server, principal.userId, principal.blockedAreas);
    // A caller that goes away mid-request must not surface as an unhandled stream error.
    server.on('error', () => undefined);
    client.on('close', () => server.destroy());
    this.adapterHost.httpAdapter.getHttpServer().emit('connection', server);

    return client;
  }
}
