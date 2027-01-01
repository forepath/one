import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { COMMANDS } from './commands.mjs';
import { toolNameOf } from './mcp-server.mjs';

test('offers every command as a tool and answers', async () => {
  const child = spawn(
    process.execPath,
    [join(dirname(fileURLToPath(import.meta.url)), '..', 'mcp.mjs')],
    {
      stdio: ['pipe', 'pipe', 'inherit'],
    },
  );
  const lines = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  const ask = async (id, method, params) => {
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`,
    );

    return JSON.parse((await lines.next()).value).result;
  };

  try {
    await ask(1, 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });
    child.stdin.write(
      '{"jsonrpc":"2.0","method":"notifications/initialized"}\n',
    );

    const { tools } = await ask(2, 'tools/list', {});
    const wrong = await ask(3, 'tools/call', {
      name: 'e2e_compare',
      arguments: { before: '../a', after: 'b' },
    });

    assert.deepEqual(
      tools.map(({ name }) => name).sort(),
      Object.keys(COMMANDS).map(toolNameOf).sort(),
    );
    assert.equal(wrong.isError, true);
    assert.match(wrong.content[0].text, /not a name/);
  } finally {
    child.kill();
  }
});
