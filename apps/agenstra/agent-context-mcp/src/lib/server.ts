import { Server, type ListToolsResult } from '@modelcontextprotocol/server';

import { callClientTool, CLIENT_TOOL_DEFINITIONS, isClientToolName } from './client-tools';
import { callContentTool, CONTENT_TOOL_DEFINITIONS, isContentToolName } from './content-tools';
import type { ContextApiClient } from './context-api.client';
import { callContextTool, CONTEXT_TOOL_DEFINITIONS } from './context-tools';
import { callDeploymentTool, DEPLOYMENT_TOOL_DEFINITIONS, isDeploymentToolName } from './deployment-tools';
import { callGraphTool, GRAPH_TOOL_DEFINITIONS, isGraphToolName } from './graph-tools';
import { callHandoffTool, HANDOFF_TOOL_DEFINITIONS, isHandoffToolName } from './handoff-tools';
import { callTaskTool, isTaskToolName, TASK_TOOL_DEFINITIONS } from './task-tools';

/**
 * Every tool the context MCP advertises, in `tools/list` order (deterministic, as the 2026-07-28 spec asks).
 * The definitions are plain JSON literals; the SDK only narrows `properties` values to JSON types.
 */
export const ALL_TOOL_DEFINITIONS: ListToolsResult['tools'] = [
  ...CONTEXT_TOOL_DEFINITIONS,
  ...CONTENT_TOOL_DEFINITIONS,
  ...TASK_TOOL_DEFINITIONS,
  ...HANDOFF_TOOL_DEFINITIONS,
  ...GRAPH_TOOL_DEFINITIONS,
  ...DEPLOYMENT_TOOL_DEFINITIONS,
  ...CLIENT_TOOL_DEFINITIONS,
] as ListToolsResult['tools'];

/**
 * Low-level MCP server for the Agenstra context tools. Tool inputs stay plain JSON Schema (advertised as written);
 * each tool module validates its own arguments. Served by `serveStdio` in `main.ts`, which speaks both 2026-07-28
 * and 2025-era protocol revisions.
 */
export function createContextMcpServer(client: ContextApiClient): Server {
  const server = new Server({ name: 'agenstra', version: '1.0.0' }, { capabilities: { tools: {} } });

  server.setRequestHandler('tools/list', async (): Promise<ListToolsResult> => ({ tools: ALL_TOOL_DEFINITIONS }));
  server.setRequestHandler('tools/call', async (request) => {
    const { name, arguments: args } = request.params;

    if (isContentToolName(name)) {
      return callContentTool(client, name, args);
    }

    if (isTaskToolName(name)) {
      return callTaskTool(client, name, args);
    }

    if (isHandoffToolName(name)) {
      return callHandoffTool(client, name, args);
    }

    if (isGraphToolName(name)) {
      return callGraphTool(client, name, args);
    }

    if (isDeploymentToolName(name)) {
      return callDeploymentTool(client, name, args);
    }

    if (isClientToolName(name)) {
      return callClientTool(client, name, args);
    }

    return callContextTool(client, name, args);
  });

  return server;
}
