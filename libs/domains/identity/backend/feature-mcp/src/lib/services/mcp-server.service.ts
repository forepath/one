import { createMcpHandler, Server } from '@modelcontextprotocol/server';
import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';

import { MCP_MAX_REQUEST_BYTES, MCP_MODULE_OPTIONS } from '../constants/mcp.constants';
import type { McpModuleOptions, McpPrincipal } from '../mcp-module.options';

import type { McpPolicy } from './mcp-policy.service';
import { type McpCallContext, McpToolsService } from './mcp-tools.service';

/** Speaks the MCP protocol (stateless streamable HTTP); the tools themselves live in {@link McpToolsService}. */
@Injectable()
export class McpServerService implements OnApplicationShutdown {
  private readonly logger = new Logger(McpServerService.name);
  private readonly handler = createMcpHandler(
    (context) => this.createServer(context.authInfo?.extra?.['context'] as Omit<McpCallContext, 'signal'>),
    {
      // Long operations: comment frames keep proxies from closing the connection.
      responseMode: 'sse',
      maxRequestBodySize: MCP_MAX_REQUEST_BYTES,
      // Tools change only with the token or the settings, which every request reads again: nothing to subscribe to.
      maxSubscriptions: 0,
      onerror: (error) => this.logger.debug(`MCP request failed: ${error.message}`),
    },
  );

  constructor(
    private readonly tools: McpToolsService,
    @Inject(MCP_MODULE_OPTIONS) private readonly options: McpModuleOptions,
  ) {}

  async handle(request: Request, principal: McpPrincipal, policy: McpPolicy): Promise<Response> {
    return await this.handler.fetch(request, {
      authInfo: {
        token: principal.tokenId,
        clientId: principal.tokenId,
        scopes: principal.scopes,
        extra: { context: { principal, policy } },
      },
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.handler.close();
  }

  private createServer(context: Omit<McpCallContext, 'signal'>): Server {
    const server = new Server(
      { name: this.options.serverName, title: this.options.productName, version: '1.0.0' },
      { capabilities: { tools: {} }, instructions: this.tools.getInstructions() },
    );

    server.setRequestHandler('tools/list', () => ({ tools: this.tools.listTools(context) }));
    server.setRequestHandler('tools/call', async (request, call) => {
      return await this.tools.callTool(request.params.name, request.params.arguments, {
        ...context,
        signal: call.mcpReq.signal,
      });
    });

    return server;
  }
}
