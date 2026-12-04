import { AGENSTRA_CONTEXT_MCP_TOOL_NAMES } from '@forepath/agenstra/shared/util-opencode-config';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport, type JSONRPCMessage } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';

import type { ContextApiClient } from './context-api.client';
import { ALL_TOOL_DEFINITIONS, createContextMcpServer } from './server';

function fakeApi(): jest.Mocked<Pick<ContextApiClient, 'list'>> {
  return { list: jest.fn().mockResolvedValue({ items: [{ id: 'k1', title: 'Doc' }] }) } as never;
}

async function connect(era: 'modern' | 'legacy', api = fakeApi()) {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const handle = serveStdio(() => createContextMcpServer(api as unknown as ContextApiClient), {
    transport: serverTransport,
  });
  const client = new Client(
    { name: 'context-spec', version: '1.0.0' },
    era === 'modern' ? { versionNegotiation: { mode: { pin: '2026-07-28' } } } : {},
  );

  await client.connect(clientTransport);

  return {
    api,
    client,
    close: async () => {
      await client.close();
      await handle.close();
    },
  };
}

function firstText(result: { content?: unknown }): string {
  const content = result.content as Array<{ type: string; text?: string }>;

  return content[0]?.text ?? '';
}

describe('agenstra context MCP server (protocol)', () => {
  it.each(['modern', 'legacy'] as const)('advertises every tool definition unchanged to %s clients', async (era) => {
    const { client, close } = await connect(era);

    try {
      expect(client.getProtocolEra()).toBe(era);

      const { tools } = await client.listTools();

      expect(tools).toHaveLength(ALL_TOOL_DEFINITIONS.length);
      expect(tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }))).toEqual(
        ALL_TOOL_DEFINITIONS,
      );
    } finally {
      await close();
    }
  });

  it.each(['modern', 'legacy'] as const)('dispatches tool calls to the context API (%s)', async (era) => {
    const { api, client, close } = await connect(era);

    try {
      const result = await client.callTool({
        name: AGENSTRA_CONTEXT_MCP_TOOL_NAMES.list,
        arguments: { ticket: 'ctx-abc' },
      });

      expect(result.isError).toBeFalsy();
      expect(api.list).toHaveBeenCalledWith('ctx-abc');
      expect(firstText(result)).toContain('k1');
    } finally {
      await close();
    }
  });

  it('keeps argument errors as isError tool results', async () => {
    const { api, client, close } = await connect('modern');

    try {
      const result = await client.callTool({ name: AGENSTRA_CONTEXT_MCP_TOOL_NAMES.list, arguments: {} });

      expect(result.isError).toBe(true);
      expect(firstText(result)).toMatch(/ticket/);
      expect(api.list).not.toHaveBeenCalled();
    } finally {
      await close();
    }
  });

  it('still answers a raw 2025-06-18 initialize from older clients', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const handle = serveStdio(() => createContextMcpServer(fakeApi() as unknown as ContextApiClient), {
      transport: serverTransport,
    });
    const received: JSONRPCMessage[] = [];

    clientTransport.onmessage = (message) => received.push(message);
    await clientTransport.start();

    try {
      await clientTransport.send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'opencode', version: '1' } },
      });
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(received[0]).toMatchObject({
        id: 1,
        result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'agenstra' } },
      });
    } finally {
      await handle.close();
    }
  });
});
