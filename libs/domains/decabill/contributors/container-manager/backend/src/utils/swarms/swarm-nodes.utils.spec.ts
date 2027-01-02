import { dockerReasonOf, lastLineOf, noticeTargetOf, serverNameOf, stackOwnerOf, without } from './swarm-nodes.utils';

describe('swarm-nodes.utils', () => {
  it('knows the owner of a stack only when both parts are there', () => {
    expect(stackOwnerOf({ ownerModule: 'application-store', ownerRef: 'inst-1' } as never)).toEqual({
      module: 'application-store',
      ref: 'inst-1',
    });
    expect(stackOwnerOf({ ownerModule: 'application-store', ownerRef: null } as never)).toBeNull();
  });

  it('names a server by its host name, then by its name', () => {
    expect(serverNameOf({ name: 'Database', item: { hostname: ' brave-viper ' } } as never)).toBe('brave-viper');
    expect(serverNameOf({ name: 'Database', item: {} } as never)).toBe('Database');
    expect(serverNameOf(null)).toBe('server');
  });

  it('sends notices to the service of a node', () => {
    expect(noticeTargetOf({ subscriptionId: 'sub-1', itemId: 'item-1', id: 'node-1' } as never)).toEqual({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
    });
  });

  it('reads the last line of an answer', () => {
    expect(lastLineOf({ stdout: 'a\n b \n\n' })).toBe('b');
    expect(lastLineOf({})).toBe('');
  });

  it('shows the explanation of Docker without tokens and temporary files', () => {
    expect(dockerReasonOf({ stderr: 'Error response from daemon: bad SWMTKN-1-abc-def\n/tmp/tmp.x1: wrong\n' })).toBe(
      'bad token\ncompose.yaml: wrong',
    );
    expect(dockerReasonOf({ stderr: 'a'.repeat(400) })).toHaveLength(300);
    expect(dockerReasonOf({ stderr: '\n' })).toBeNull();
  });

  it('leaves out what is in the other list', () => {
    const [a, b] = [{ node: 'a' }, { node: 'b' }] as never[];

    expect(without([a, b] as never, [a] as never)).toEqual([b]);
  });
});
