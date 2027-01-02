import { SearchOfWorkspacesService } from './search-of-workspaces.service';

describe('SearchOfWorkspacesService', () => {
  it('keeps the search index up to date', async () => {
    const index = { upsertSafe: jest.fn(), deleteSafe: jest.fn() };
    const listener = new SearchOfWorkspacesService(index as never);
    const at = new Date('2026-01-01');
    const workspace = { id: 'w1', name: 'Main', endpoint: 'https://a.test', createdAt: at, updatedAt: at } as never;

    await listener.onCreated(workspace);
    await listener.onUpdated(workspace);
    await listener.onRemoved(workspace);

    expect(index.upsertSafe).toHaveBeenCalledTimes(2);
    expect(index.upsertSafe).toHaveBeenCalledWith('clients', expect.objectContaining({ id: 'w1', name: 'Main' }));
    expect(index.deleteSafe).toHaveBeenCalledWith('clients', 'w1');
  });
});
