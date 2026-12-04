import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport, type JSONRPCMessage } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';

import { createCodeMcpServer } from './server';

const EXPECTED_TOOLS = ['code_generate', 'code_generator_schema', 'code_list_generators'];

async function connect(era: 'modern' | 'legacy') {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const handle = serveStdio(() => createCodeMcpServer(), { transport: serverTransport });
  const client = new Client(
    { name: 'code-spec', version: '1.0.0' },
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

describe('code MCP server (protocol)', () => {
  it.each(['modern', 'legacy'] as const)('serves tools, prompt and resource to %s clients', async (era) => {
    const { client, close } = await connect(era);

    try {
      expect(client.getProtocolEra()).toBe(era);

      const { tools } = await client.listTools();

      expect(tools.map((t) => t.name).sort()).toEqual(EXPECTED_TOOLS);
      expect(tools.find((t) => t.name === 'code_generate')?.inputSchema).toMatchObject({
        type: 'object',
        properties: { generator: { type: 'string' }, options: { type: 'object' }, confirm: { type: 'boolean' } },
        required: ['generator'],
      });

      const listed = JSON.parse(firstText(await client.callTool({ name: 'code_list_generators', arguments: {} }))) as {
        generators: Array<{ name: string }>;
      };

      expect(listed.generators.map((g) => g.name)).toEqual(expect.arrayContaining(['backend', 'lib', 'mcp']));

      const schema = await client.callTool({ name: 'code_generator_schema', arguments: { generator: 'mcp' } });

      expect(schema.isError).toBeFalsy();
      expect(firstText(schema)).toContain('MCP Server Generator');

      const resource = await client.readResource({ uri: 'skill://code' });

      expect(resource.contents[0]).toMatchObject({ uri: 'skill://code', mimeType: 'text/markdown' });
    } finally {
      await close();
    }
  });

  it('refuses mutating generator runs without confirm', async () => {
    const { client, close } = await connect('modern');

    try {
      const result = await client.callTool({ name: 'code_generate', arguments: { generator: 'lib' } });

      expect(result.isError).toBe(true);
      expect(JSON.parse(firstText(result))).toMatchObject({ skipped: true });
    } finally {
      await close();
    }
  });

  it.each(['modern', 'legacy'] as const)('rejects arguments outside the input schema (%s)', async (era) => {
    const { client, close } = await connect(era);

    try {
      const result = await client.callTool({ name: 'code_generate', arguments: { generator: 'lib', confirm: 'yes' } });

      expect(result.isError).toBe(true);
      expect(firstText(result)).toMatch(/confirm/i);
    } finally {
      await close();
    }
  });

  it('still answers a raw 2025-06-18 initialize from older clients', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const handle = serveStdio(() => createCodeMcpServer(), { transport: serverTransport });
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
