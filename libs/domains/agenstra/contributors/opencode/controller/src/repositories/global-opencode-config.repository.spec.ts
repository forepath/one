import { GlobalOpencodeConfigRepository } from './global-opencode-config.repository';

describe('GlobalOpencodeConfigRepository', () => {
  const table = { find: jest.fn(), create: jest.fn((row: object) => row), save: jest.fn(async (row: object) => row) };
  const repository = new GlobalOpencodeConfigRepository(table as never);

  it('reads the newest row, or null when nothing was saved yet', async () => {
    table.find.mockResolvedValueOnce([{ id: 'a' }]).mockResolvedValueOnce([]);

    await expect(repository.findCurrent()).resolves.toEqual({ id: 'a' });
    await expect(repository.findCurrent()).resolves.toBeNull();
    expect(table.find).toHaveBeenCalledWith({ take: 1, order: { updatedAt: 'DESC' } });
  });

  it('stores a new row', async () => {
    const row = repository.create();

    await expect(repository.save(row)).resolves.toBe(row);
    expect(table.save).toHaveBeenCalledWith(row);
  });
});
