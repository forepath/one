#!/usr/bin/env node
// The same tools for AI agents, over stdio.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { serveStdio } from '@modelcontextprotocol/server/stdio';

import { E2e } from './lib/e2e.mjs';
import { createE2eMcpServer } from './lib/mcp-server.mjs';

const server = createE2eMcpServer(
  new E2e(resolve(dirname(fileURLToPath(import.meta.url)), '../../.e2e')),
);

// Standard output belongs to the protocol
serveStdio(() => server, {
  onerror: (error) => console.error(`[e2e-mcp] ${error.message}`),
});
