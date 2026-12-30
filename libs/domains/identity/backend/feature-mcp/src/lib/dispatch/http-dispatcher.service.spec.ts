import type { McpHttpBinding } from '../catalog/mcp-catalog.types';

import { buildRequestPath } from './http-dispatcher.service';

const FILE: McpHttpBinding = {
  method: 'GET',
  path: '/agents/{id}/files/{path}',
  parameters: [
    { name: 'id', in: 'path', required: true },
    { name: 'path', in: 'path', required: true, multiSegment: true },
    { name: 'tags', in: 'query', required: false },
    { name: 'context', in: 'query', required: true },
  ],
  responseContentTypes: [],
};
const query = { context: 'app' };

describe('buildRequestPath', () => {
  it('encodes values and keeps the slashes of multi-segment parameters', () => {
    expect(
      buildRequestPath(FILE, {
        pathParameters: { id: 'a/b?c', path: 'docs/über uns.md' },
        query: { ...query, tags: ['x', 'y&z'] },
      }),
    ).toBe('/agents/a%2Fb%3Fc/files/docs/%C3%BCber%20uns.md?tags=x&tags=y%26z&context=app');
  });

  it.each(['../secret', 'docs/../../x', '/etc/passwd', 'docs//x', './x', ''])('refuses the path "%s"', (path) => {
    expect(() => buildRequestPath(FILE, { pathParameters: { id: '1', path }, query })).toThrow('missing or invalid');
  });

  it('names missing and unknown query parameters', () => {
    const pathParameters = { id: '1', path: 'x' };

    expect(() => buildRequestPath(FILE, { pathParameters })).toThrow('"context" is required');
    expect(() => buildRequestPath(FILE, { pathParameters, query: { ...query, other: 1 } })).toThrow('Unknown query');
  });
});
