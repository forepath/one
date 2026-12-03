import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport, type JSONRPCMessage } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';

import { createAiMcpServer } from './server';

const EXPECTED_TOOLS = ['ai_list_tools', 'ai_read_context', 'ai_transform', 'ai_validate'];

async function connect(era: 'modern' | 'legacy') {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const handle = serveStdio(() => createAiMcpServer(), { transport: serverTransport });
  const client = new Client(
    { name: 'ai-spec', version: '1.0.0' },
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

describe('ai MCP server (protocol)', () => {
  it.each(['modern', 'legacy'] as const)('serves tools, prompt and resource to %s clients', async (era) => {
    const { client, close } = await connect(era);

    try {
      expect(client.getProtocolEra()).toBe(era);

      const { tools } = await client.listTools();

      expect(tools.map((t) => t.name).sort()).toEqual(EXPECTED_TOOLS);
      expect(tools.find((t) => t.name === 'ai_transform')?.inputSchema).toMatchObject({
        type: 'object',
        properties: { targets: { type: 'array' }, dryRun: { type: 'boolean' } },
      });

      const listed = await client.callTool({ name: 'ai_list_tools', arguments: {} });

      expect(JSON.parse(firstText(listed)).tools).toEqual(expect.arrayContaining(['cursor', 'opencode']));

      const prompt = await client.getPrompt({ name: 'ai' });

      expect((prompt.messages[0].content as { text: string }).text.length).toBeGreaterThan(20);

      const resource = await client.readResource({ uri: 'skill://ai' });

      expect(resource.contents[0]).toMatchObject({ uri: 'skill://ai', mimeType: 'text/markdown' });
    } finally {
      await close();
    }
  });

  it('validates the workspace .agenstra without writing files', async () => {
    const { client, close } = await connect('modern');

    try {
      const result = await client.callTool({ name: 'ai_validate', arguments: {} });
      const payload = JSON.parse(firstText(result));

      expect(result.isError).toBeFalsy();
      expect(payload).toHaveProperty('agenstraDir');
      expect(Array.isArray(payload.validation)).toBe(true);
    } finally {
      await close();
    }
  });

  it.each(['modern', 'legacy'] as const)('rejects unknown transform targets (%s)', async (era) => {
    const { client, close } = await connect(era);

    try {
      const result = await client.callTool({ name: 'ai_transform', arguments: { targets: ['not-a-tool'] } });

      expect(result.isError).toBe(true);
      expect(firstText(result)).toMatch(/targets/i);
    } finally {
      await close();
    }
  });

  it('still answers a raw 2025-06-18 initialize from older clients', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const handle = serveStdio(() => createAiMcpServer(), { transport: serverTransport });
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
