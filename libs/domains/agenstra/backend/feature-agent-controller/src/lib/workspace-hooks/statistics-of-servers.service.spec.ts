import { StatisticsOfServersService } from './statistics-of-servers.service';

describe('StatisticsOfServersService', () => {
  const statistics = { recordEntityCreated: jest.fn(), recordEntityDeleted: jest.fn() };
  const listener = new StatisticsOfServersService(statistics as never);
  const details = {
    clientId: 'w1',
    providerType: 'acme',
    serverId: 's1',
    serverName: 'server',
    publicIp: '192.0.2.4',
    privateIp: undefined,
    providerMetadata: '{"region":"x1"}',
  };

  it('records an ordered server with what is known about it, and who ordered it', async () => {
    await listener.onCreated({ id: 'r1', ...details, createdAt: new Date() } as never, 'u1');

    expect(statistics.recordEntityCreated).toHaveBeenCalledWith('provisioning_reference', 'r1', details, 'u1');
  });

  it('records a deleted server', async () => {
    await listener.onRemoved({ id: 'r1', ...details });

    expect(statistics.recordEntityDeleted).toHaveBeenCalledWith('provisioning_reference', 'r1', undefined);
  });
});
