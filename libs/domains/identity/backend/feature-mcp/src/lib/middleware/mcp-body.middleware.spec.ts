import { PassThrough } from 'node:stream';

import type { Request } from 'express';

import { isSingleMessage, readMcpBody } from './mcp-body.middleware';

function requestOf(headers: Record<string, string> = {}) {
  return Object.assign(new PassThrough(), { headers }) as unknown as PassThrough & Request;
}

describe('readMcpBody', () => {
  it('returns the complete body', async () => {
    const req = requestOf();

    req.write('ab');
    req.end('c');

    expect((await readMcpBody(req, 10, 1_000)).toString()).toBe('abc');
  });

  it('stops at the size limit without destroying the connection', async () => {
    const req = requestOf();

    req.write('x'.repeat(11));

    await expect(readMcpBody(req, 10, 1_000)).resolves.toBe('too_large');
    expect(req.destroyed).toBe(false);
    await expect(readMcpBody(requestOf({ 'content-length': '11' }), 10, 1_000)).resolves.toBe('too_large');
  });

  it('reports clients that go away', async () => {
    const req = requestOf();
    const body = readMcpBody(req, 10, 1_000);

    req.destroy(new Error('aborted'));

    await expect(body).resolves.toBe('aborted');
  });

  it('gives up on slow clients', async () => {
    const req = requestOf();

    req.write('{');

    await expect(readMcpBody(req, 10, 20)).resolves.toBe('timeout');
  });
});

describe('isSingleMessage', () => {
  it.each(['[]', ' \n\t[{}]', '\uFEFF[{}]'])('refuses the batch %j', (body) => {
    expect(isSingleMessage(Buffer.from(body))).toBe(false);
  });

  it.each(['{}', '', ' {"a":[]}'])('accepts %j', (body) => {
    expect(isSingleMessage(Buffer.from(body))).toBe(true);
  });

  it('does not search through a body of white space', () => {
    expect(isSingleMessage(Buffer.alloc(10_000_000, ' '))).toBe(false);
  });
});
