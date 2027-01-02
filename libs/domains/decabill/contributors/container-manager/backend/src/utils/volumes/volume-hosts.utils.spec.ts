import { UNREACHABLE_EXIT_CODE } from '../../constants/swarm-exit-codes.constants';

import { failure, isJoined, isShared, joinedServers, metaOf } from './volume-hosts.utils';

const user = (service: string) => ({ stack: 'shop', service, target: '/data', constraints: [] });

describe('volume-hosts.utils', () => {
  it('reads the last line of an error, and whether the server answered at all', () => {
    expect(failure({ code: 1, stderr: 'first\nno space\n' })).toMatchObject({ error: 'no space', unreachable: false });
    expect(failure({ code: UNREACHABLE_EXIT_CODE })).toMatchObject({
      error: 'The server refused the command',
      unreachable: true,
    });
  });

  it('describes a volume for its folder', () => {
    const row = { id: 'v1', stackName: 'shop', key: 'data', users: [user('db'), user('db'), user('web')] } as never;

    expect(metaOf(row)).toEqual({ id: 'v1', stack: 'shop', services: ['shop_db', 'shop_web'], volume: 'data' });
    expect(isShared(row)).toBe(true);
    expect(isShared({ users: [user('db'), user('db')] } as never)).toBe(false);
  });

  it('only uses servers that are in the swarm and known', () => {
    const ready = { itemId: 'a', dockerNodeId: 'n1', state: 'ready' } as never;
    const planned = { itemId: 'b', dockerNodeId: null, state: 'ready' } as never;
    const unknown = { itemId: 'c', dockerNodeId: 'n3', state: 'ready' } as never;
    const server = { name: 'A' };

    expect([ready, planned].map(isJoined)).toEqual([true, false]);
    expect(joinedServers({ nodes: [ready, planned, unknown], servers: new Map([['a', server]]) } as never)).toEqual([
      { node: ready, server },
    ]);
  });
});
