#!/usr/bin/env node
/**
 * MCP server for @forepath/ai (.agenstra validate / transform).
 * Prefer these tools over hand-editing Cursor/OpenCode configs.
 *
 * `serveStdio` answers 2026-07-28 clients (`server/discover`, per-request `_meta`) and 2025-era clients
 * (`initialize` handshake) from the same server.
 */
import { serveStdio } from '@modelcontextprotocol/server/stdio';

import { createAiMcpServer } from './lib/mcp/server';

function fail(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error);

  console.error(`[ai-mcp] Failed: ${message}`);
  process.exit(1);
}

try {
  // Build eagerly so a broken install (e.g. missing SKILL.md) fails at startup, not on the first request.
  const server = createAiMcpServer();

  serveStdio(() => server, {
    onerror: (error) => console.error(`[ai-mcp] ${error.message}`),
  });
} catch (error) {
  fail(error);
}
