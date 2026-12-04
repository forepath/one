import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport, type JSONRPCMessage } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';

import { createGraphMcpServer } from './server';

const EXPECTED_TOOLS = ['graph_docs', 'graph_endpoint', 'graph_impact', 'graph_mentions', 'graph_r1', 'graph_search'];

async function connect(era: 'modern' | 'legacy') {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const handle = serveStdio(() => createGraphMcpServer(), { transport: serverTransport });
  const client = new Client(
    { name: 'graph-spec', version: '1.0.0' },
    era === 'modern' ? { versionNegotiation: { mode: { pin: '2026-07-28' } } } : {},
  );

  await client.connect(clientTransport);

  return {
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

describe('knowledge-graph MCP server (protocol)', () => {
  it.each(['modern', 'legacy'] as const)('serves tools, prompt and resource to %s clients', async (era) => {
    const { client, close } = await connect(era);

    try {
      expect(client.getProtocolEra()).toBe(era);
      expect(client.getNegotiatedProtocolVersion()).toBe(era === 'modern' ? '2026-07-28' : '2025-11-25');

      const { tools } = await client.listTools();

      expect(tools.map((t) => t.name).sort()).toEqual(EXPECTED_TOOLS);
      expect(tools.find((t) => t.name === 'graph_r1')?.inputSchema).toMatchObject({
        type: 'object',
        properties: { project: { type: 'string' } },
        required: ['project'],
      });

      const prompt = await client.getPrompt({ name: 'graph' });

      expect((prompt.messages[0].content as { text: string }).text).toContain('Knowledge Graph Skill');

      const resource = await client.readResource({ uri: 'skill://graph' });

      expect(resource.contents[0]).toMatchObject({ uri: 'skill://graph', mimeType: 'text/markdown' });
    } finally {
      await close();
    }
  });

  it('returns tool errors as isError results', async () => {
    const { client, close } = await connect('modern');

    try {
      const result = await client.callTool({ name: 'graph_r1', arguments: { project: 'definitely-not-a-project' } });

      expect(result.isError).toBe(true);
      expect(JSON.parse(firstText(result))).toHaveProperty('error');
    } finally {
      await close();
    }
  });

  it.each(['modern', 'legacy'] as const)('rejects arguments outside the input schema (%s)', async (era) => {
    const { client, close } = await connect(era);

    try {
      const result = await client.callTool({ name: 'graph_search', arguments: { keyword: 'x', limit: 5000 } });

      expect(result.isError).toBe(true);
      expect(firstText(result)).toMatch(/limit/i);
    } finally {
      await close();
    }
  });

  it('still answers a raw 2025-06-18 initialize from older clients', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const handle = serveStdio(() => createGraphMcpServer(), { transport: serverTransport });
    const received: JSONRPCMessage[] = [];

    clientTransport.onmessage = (message) => received.push(message);
    await clientTransport.start();

    try {
      await clientTransport.send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'old', version: '1' } },
      });
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(received[0]).toMatchObject({ id: 1, result: { protocolVersion: '2025-06-18' } });
    } finally {
      await handle.close();
    }
  });
});
