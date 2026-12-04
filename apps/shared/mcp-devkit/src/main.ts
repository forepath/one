/**
 * Devkit MCP server (stdio): generators of @forepath/code and Markdown docs under docs/.
 *
 * `serveStdio` answers 2026-07-28 clients (`server/discover`, per-request `_meta`) and 2025-era clients
 * (`initialize` handshake) from the same server.
 */
import { serveStdio } from '@modelcontextprotocol/server/stdio';

import { createDevkitMcpServer } from './lib/server';

const server = createDevkitMcpServer(process.cwd());

serveStdio(() => server, {
  onerror: (error) => console.error(`[devkit-mcp] ${error.message}`),
});
