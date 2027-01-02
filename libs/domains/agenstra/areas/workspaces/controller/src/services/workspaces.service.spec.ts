import { WorkspacesService } from './workspaces.service';

describe('WorkspacesService', () => {
  const entity = { id: 'w1', name: 'Main', endpoint: 'https://manager.test', apiKey: 'secret', userId: null };
  const clients = {
    findById: jest.fn(async (id: string) => (id === 'w1' ? entity : null)),
    getById: jest.fn(async () => entity),
    listByIds: jest.fn(async () => [entity]),
    listIds: jest.fn(async () => ['w1']),
    listForStatistics: jest.fn(async () => [{ id: 'w1' }]),
    count: jest.fn(async () => 1),
  };
  const workspaces = new WorkspacesService(clients as never);

  it('never hands over credentials', async () => {
    const results = [
      await workspaces.findById('w1'),
      await workspaces.getById('w1'),
      ...(await workspaces.listByIds(['w1'])),
    ];

    for (const result of results) {
      expect(result).toMatchObject({ id: 'w1', name: 'Main', userId: null });
      expect(result).not.toHaveProperty('apiKey');
    }
  });

  it('says when there is no such workspace', async () => {
    await expect(workspaces.findById('other')).resolves.toBeNull();
  });

  it('counts and lists all of them', async () => {
    await expect(workspaces.listIds()).resolves.toEqual(['w1']);
    await expect(workspaces.listForStatistics()).resolves.toEqual([{ id: 'w1' }]);
    await expect(workspaces.count()).resolves.toBe(1);
  });
});
