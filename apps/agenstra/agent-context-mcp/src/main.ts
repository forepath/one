/**
 * Agenstra context MCP server (stdio). Shipped in the worker image and started by OpenCode as the
 * platform-managed `agenstra` MCP server. Prompts only carry hints plus a context ticket; this server
 * reads the referenced tickets / knowledge from the agent-manager on demand, changes them (approved by the user or
 * allowed for the run), lets the agent manage its own recurring tasks and hand tasks over to other agents of its
 * workspace, explore structural graphs of its own and other mounted environments, follow / start the CI/CD
 * deployment workflows available to its environment (run actions decided like content changes) and propose
 * deployment workflows for itself (pending until a workspace admin approves them).
 *
 * Stdout is reserved for MCP JSON-RPC — diagnostics go to stderr only.
 */
import { serveStdio } from '@modelcontextprotocol/server/stdio';

import { ContextApiClient, readContextApiConfig } from './lib/context-api.client';
import { createContextMcpServer } from './lib/server';
import { waitForContextApi } from './lib/startup';

async function main(): Promise<void> {
  const client = new ContextApiClient(readContextApiConfig());

  // Fail fast when the manager is unreachable or the token is wrong: OpenCode then reports the server as
  // failed and the agent-manager falls back to inlining context into prompts.
  await waitForContextApi(client);

  const server = createContextMcpServer(client);

  // `serveStdio` answers 2026-07-28 clients (`server/discover`, per-request `_meta`) and 2025-era clients
  // (`initialize` handshake, e.g. OpenCode's MCP client) from the same server.
  serveStdio(() => server, {
    onerror: (error) => process.stderr.write(`[agenstra-context-mcp] ${error.message}\n`),
  });
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);

  process.stderr.write(`[agenstra-context-mcp] ${message}\n`);
  process.exit(1);
});
