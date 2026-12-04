#!/usr/bin/env node
/**
 * MCP server for knowledge-graph recipes (stdio).
 * Prefer these tools over loading graph/graph.json into model context.
 *
 * `serveStdio` answers 2026-07-28 clients (`server/discover`, per-request `_meta`) and 2025-era clients
 * (`initialize` handshake) from the same server.
 */
import { serveStdio } from '@modelcontextprotocol/server/stdio';

import { createGraphMcpServer } from './lib/mcp/server';

function fail(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[forepath/graph-mcp] Failed: ${message}`);
  process.exit(1);
}

try {
  // Build eagerly so a broken install (e.g. missing SKILL.md) fails at startup, not on the first request.
  const server = createGraphMcpServer();

  serveStdio(() => server, {
    onerror: (error) => console.error(`[forepath/graph-mcp] ${error.message}`),
  });
} catch (error) {
  fail(error);
}
