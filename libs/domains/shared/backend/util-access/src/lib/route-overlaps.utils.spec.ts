import { findRouteOverlaps } from './route-overlaps.utils';

const overlapsOf = (...routes: string[]) => findRouteOverlaps(routes.map((route) => ({ route })));

describe('findRouteOverlaps', () => {
  it('names routes that answer the same address, the first one first', () => {
    expect(overlapsOf('GET /agents/progress', 'GET /agents/:id', 'GET /agents')).toEqual([
      'GET /agents/progress before GET /agents/:id',
    ]);
    expect(overlapsOf('GET /agents/:id', 'GET /agents/progress')).toEqual([
      'GET /agents/:id before GET /agents/progress',
    ]);
  });

  it('knows that GET also answers HEAD, and ALL answers everything', () => {
    expect(overlapsOf('HEAD /files/*path', 'GET /files/*path', 'ALL /files/:id')).toHaveLength(3);
    expect(overlapsOf('GET /files/:id', 'POST /files/:id')).toEqual([]);
  });

  it('follows wildcards to the end of the address', () => {
    expect(overlapsOf('GET /files/*path', 'GET /files/:id/preview/:page')).toHaveLength(1);
    expect(overlapsOf('GET /files/*path', 'GET /files')).toEqual([]);
    expect(overlapsOf('GET /a/:id/files', 'GET /a/:id/chats')).toEqual([]);
  });
});
