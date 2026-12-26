import { AddonMetersRepository } from './addon-meters.repository';

describe('AddonMetersRepository', () => {
  const rows = {
    find: jest.fn(async () => []),
    findOne: jest.fn(async (): Promise<object | null> => null),
    count: jest.fn(async () => 2),
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
    delete: jest.fn(),
  };
  const repository = new AddonMetersRepository(rows as never);

  beforeEach(() => jest.clearAllMocks());

  it('loads the links with their meters in a stable order', async () => {
    await repository.findByAddonId('addon-1');
    expect(rows.find).toHaveBeenCalledWith({
      where: { addonId: 'addon-1' },
      relations: { meter: true },
      order: { createdAt: 'ASC' },
    });
    rows.find.mockClear();
    await expect(repository.findByAddonIds([])).resolves.toEqual([]);
    expect(rows.find).not.toHaveBeenCalled();
    await repository.findByAddonIds(['addon-1']);
    expect(rows.find).toHaveBeenCalledTimes(1);
    await expect(repository.countByMeterId('meter-1')).resolves.toBe(2);
  });

  it('replaces the links; without an own price the catalog price stays', async () => {
    await expect(
      repository.replaceForAddon('addon-1', [{ meterId: 'm-1' }, { meterId: 'm-2', unitPriceNet: '0' }]),
    ).resolves.toEqual([
      { addonId: 'addon-1', meterId: 'm-1', unitPriceNet: null },
      { addonId: 'addon-1', meterId: 'm-2', unitPriceNet: '0' },
    ]);
    expect(rows.delete).toHaveBeenCalledWith({ addonId: 'addon-1' });
    await expect(repository.replaceForAddon('addon-1', [])).resolves.toEqual([]);
    expect(rows.save).toHaveBeenCalledTimes(1);
  });

  it('changes and removes one link', async () => {
    await expect(repository.update('link-1', {})).rejects.toThrow('not found');
    await expect(repository.findByAddonAndMeterOrThrow('addon-1', 'm-1')).rejects.toThrow('not found');
    rows.findOne.mockResolvedValue({ id: 'link-1', unitPriceNet: '1' });
    await expect(repository.update('link-1', { unitPriceNet: '2' })).resolves.toEqual({
      id: 'link-1',
      unitPriceNet: '2',
    });
    await repository.deleteByAddonAndMeter('addon-1', 'm-1');
    expect(rows.delete).toHaveBeenCalledWith({ addonId: 'addon-1', meterId: 'm-1' });
  });
});
