import { NotFoundException } from '@nestjs/common';

import { ProvisioningReferencesRepository } from './provisioning-references.repository';

describe('ProvisioningReferencesRepository', () => {
  const row = { id: 'r1', clientId: 'w1', providerType: 'acme', serverId: 's1' };
  const table = {
    findOne: jest.fn(),
    existsBy: jest.fn(),
    create: jest.fn((entry: object) => ({ ...entry, built: true })),
    save: jest.fn(async (entry: object) => ({ id: 'r1', ...entry })),
    update: jest.fn(),
  };
  const references = new ProvisioningReferencesRepository(table as never);

  beforeEach(() => jest.clearAllMocks());

  it('finds the server of a workspace', async () => {
    table.findOne.mockResolvedValueOnce(row).mockResolvedValueOnce(null);

    await expect(references.findByClientId('w1')).resolves.toBe(row);
    await expect(references.findByClientId('w2')).resolves.toBeNull();
    expect(table.findOne).toHaveBeenCalledWith({ where: { clientId: 'w1' } });
  });

  it('saves a new server', async () => {
    const { id: _id, ...entry } = row;

    await expect(references.create(entry)).resolves.toEqual({ ...row, built: true });
  });

  it('stores what has changed', async () => {
    table.existsBy.mockResolvedValue(true);

    await references.update('r1', { publicIp: '192.0.2.5' });

    expect(table.update).toHaveBeenCalledWith('r1', { publicIp: '192.0.2.5' });
  });

  it('does not change a server that is gone', async () => {
    table.existsBy.mockResolvedValue(false);

    await expect(references.update('r1', { publicIp: '192.0.2.5' })).rejects.toThrow(
      new NotFoundException("Provisioning reference with id 'r1' not found"),
    );
    expect(table.update).not.toHaveBeenCalled();
  });
});
