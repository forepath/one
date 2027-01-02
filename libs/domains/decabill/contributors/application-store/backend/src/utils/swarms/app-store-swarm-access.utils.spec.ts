import { blockerOf, isLive } from './app-store-swarm-access.utils';

const item = (more: object = {}) =>
  ({
    provisioningStatus: 'active',
    providerReference: 'server-1',
    suspendedAt: null,
    subscription: { status: 'active' },
    ...more,
  }) as never;
const swarm = { state: 'active', nodes: [{ itemId: 'a' }] } as never;
const servers = (modules: string[], more: object = {}) =>
  new Map([['a', { item: item(more), live: true, modules: new Set(modules) }]]) as never;

describe('access to applications in swarms', () => {
  it('needs a server that runs and is paid for', () => {
    expect(isLive(item())).toBe(true);
    expect(isLive(item({ providerReference: ' ' }))).toBe(false);
    expect(isLive(item({ subscription: undefined }))).toBe(false);
  });

  it('needs the store on one of the servers', () => {
    expect(blockerOf(swarm, servers(['application-store']), false)).toBeNull();
    expect(blockerOf(swarm, servers([]), false)).toBe('store_missing');
    expect(blockerOf({ state: 'dissolving', nodes: [] } as never, servers([]), false)).toBe('dissolving');
  });

  it('stays closed for customers while the servers are suspended', () => {
    const suspended = servers(['application-store'], { suspendedAt: new Date() });

    expect(blockerOf(swarm, suspended, false)).toBe('suspended');
    expect(blockerOf(swarm, suspended, true)).toBeNull();
  });
});
