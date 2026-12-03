import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';

import { createDevkitMcpServer, resolveDevkitRoot } from './server';

const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const EXPECTED_TOOLS = [
  'devkit_get_doc',
  'devkit_get_generator',
  'devkit_list_docs',
  'devkit_list_generators',
  'devkit_validate_generator',
];

async function connect(workspaceRoot: string, era: 'modern' | 'legacy' = 'modern') {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const handle = serveStdio(() => createDevkitMcpServer(workspaceRoot), { transport: serverTransport });
  const client = new Client(
    { name: 'devkit-spec', version: '1.0.0' },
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

function firstJson(result: { content?: unknown }): Record<string, unknown> {
  const content = result.content as Array<{ type: string; text?: string }>;

  return JSON.parse(content[0]?.text ?? '{}');
}

describe('devkit MCP server', () => {
  it('resolves generators from the @forepath/code package', () => {
    expect(resolveDevkitRoot('/ws')).toBe(path.resolve('/ws', 'tools', 'code'));
    expect(fs.existsSync(path.join(resolveDevkitRoot(REPO_ROOT), 'generators.json'))).toBe(true);
  });

  it.each(['modern', 'legacy'] as const)('lists and describes generators for %s clients', async (era) => {
    const { client, close } = await connect(REPO_ROOT, era);

    try {
      expect(client.getProtocolEra()).toBe(era);

      const { tools } = await client.listTools();

      expect(tools.map((t) => t.name).sort()).toEqual(EXPECTED_TOOLS);

      const listed = await client.callTool({ name: 'devkit_list_generators', arguments: {} });
      const payload = firstJson(listed) as { package: string; generators: Array<{ name: string }> };

      expect(listed.isError).toBeFalsy();
      expect(payload.package).toBe('@forepath/code');
      expect(payload.generators.map((g) => g.name)).toEqual(expect.arrayContaining(['backend', 'mcp']));

      const one = await client.callTool({ name: 'devkit_get_generator', arguments: { name: 'mcp' } });

      expect(firstJson(one)).toMatchObject({ name: 'mcp', command: { package: '@forepath/code', generator: 'mcp' } });
    } finally {
      await close();
    }
  });

  it('reports unknown and prototype generator names as errors', async () => {
    const { client, close } = await connect(REPO_ROOT);

    try {
      for (const name of ['nope', '__proto__', 'constructor']) {
        const result = await client.callTool({ name: 'devkit_get_generator', arguments: { name } });

        expect(result.isError).toBe(true);
        expect(String(firstJson(result).error)).toContain(`Generator not found: ${name}`);
      }
    } finally {
      await close();
    }
  });

  describe('docs access', () => {
    let tmp: string;

    beforeAll(() => {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-docs-'));
      fs.mkdirSync(path.join(tmp, 'docs', 'guide'), { recursive: true });
      fs.writeFileSync(path.join(tmp, 'docs', 'guide', 'intro.md'), '# Intro\n\n## Setup\n\nHello\n');
      fs.mkdirSync(path.join(tmp, 'docs-evil'));
      fs.writeFileSync(path.join(tmp, 'docs-evil', 'secret.md'), '# Secret\n');
      fs.writeFileSync(path.join(tmp, 'outside.md'), '# Outside\n');
      fs.symlinkSync(path.join(tmp, 'outside.md'), path.join(tmp, 'docs', 'link.md'));
    });

    afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

    it('reads docs inside docs/', async () => {
      const { client, close } = await connect(tmp);

      try {
        const result = await client.callTool({ name: 'devkit_get_doc', arguments: { path: 'guide/intro.md' } });

        expect(result.isError).toBeFalsy();
        expect(firstJson(result)).toMatchObject({ title: 'Intro', headings: [{ level: 2, text: 'Setup' }] });
      } finally {
        await close();
      }
    });

    it.each(['../docs-evil/secret.md', '../outside.md', 'link.md', '/etc/hostname', '.'])(
      'refuses %s (escapes docs root)',
      async (rel) => {
        const { client, close } = await connect(tmp);

        try {
          const result = await client.callTool({ name: 'devkit_get_doc', arguments: { path: rel } });

          expect(result.isError).toBe(true);
          expect(String(firstJson(result).error)).toMatch(/Path escapes docs root|ENOENT/);
          expect(JSON.stringify(result)).not.toMatch(/Secret|Outside/);
        } finally {
          await close();
        }
      },
    );
  });
});
