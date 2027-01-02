import { AdminSwarmsNavigation } from './admin-swarms.navigation';

describe('AdminSwarmsNavigation', () => {
  const queries = { isVisible: jest.fn().mockResolvedValue(true) };
  const entry = new AdminSwarmsNavigation(queries as never);

  it('offers the page when anybody can have a swarm, whoever asks', async () => {
    expect([entry.id, entry.area]).toEqual(['swarms', 'admin']);
    await expect(entry.isVisible()).resolves.toBe(true);
    expect(queries.isVisible).toHaveBeenCalledWith();
  });
});
