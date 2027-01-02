import { ClientOpencodeConfigRepository } from './client-opencode-config.repository';

describe('ClientOpencodeConfigRepository', () => {
  const table = {
    findOne: jest.fn(async () => null),
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
  };
  const repository = new ClientOpencodeConfigRepository(table as never);

  it('reads and stores the configuration of one workspace', async () => {
    await expect(repository.findByClientId('client-1')).resolves.toBeNull();
    expect(table.findOne).toHaveBeenCalledWith({ where: { clientId: 'client-1' } });
    await expect(repository.save(repository.create('client-1'))).resolves.toEqual({ clientId: 'client-1' });
  });
});
