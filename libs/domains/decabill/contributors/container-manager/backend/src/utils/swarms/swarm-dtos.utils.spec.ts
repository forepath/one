import { toNodeDto } from './swarm-dtos.utils';

describe('swarm-dtos.utils', () => {
  const node = { id: 'node-1', itemId: 'item-1', role: 'manager', joinedAt: new Date(0) } as never;

  it('shows a node with its server', () => {
    const server = {
      name: 'Database',
      item: { hostname: ' brave-viper ' },
      subscription: { number: 'SUB-1' },
      endsAt: new Date(1_000),
    } as never;

    expect(toNodeDto(node, server)).toMatchObject({
      id: 'node-1',
      name: 'Database',
      hostname: 'brave-viper',
      subscriptionNumber: 'SUB-1',
      endsAt: '1970-01-01T00:00:01.000Z',
      joinedAt: '1970-01-01T00:00:00.000Z',
    });
  });

  it('shows one without a server as well', () => {
    expect(toNodeDto(node, undefined)).toMatchObject({ name: null, hostname: null, endsAt: null });
  });
});
