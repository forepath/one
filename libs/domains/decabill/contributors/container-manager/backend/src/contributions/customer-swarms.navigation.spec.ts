import { CustomerSwarmsNavigation } from './customer-swarms.navigation';

describe('CustomerSwarmsNavigation', () => {
  const queries = { isVisible: jest.fn(async (userId?: string) => userId === 'user-1') };
  const entry = new CustomerSwarmsNavigation(queries as never);

  it('offers the page to customers who can have a swarm', async () => {
    expect([entry.id, entry.area]).toEqual(['swarms', 'customer']);
    await expect(entry.isVisible({ userId: 'user-1' } as never)).resolves.toBe(true);
    await expect(entry.isVisible({ userId: 'user-2' } as never)).resolves.toBe(false);
  });
});
