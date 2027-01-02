import { StatisticsOfWorkspacesService } from './statistics-of-workspaces.service';

describe('StatisticsOfWorkspacesService', () => {
  it('records what happened to a workspace, and who did it', async () => {
    const statistics = {
      recordEntityCreated: jest.fn(),
      recordEntityUpdated: jest.fn(),
      recordEntityDeleted: jest.fn(),
    };
    const listener = new StatisticsOfWorkspacesService(statistics as never);
    const workspace = { id: 'w1' } as never;

    await listener.onCreated(workspace, 'u1');
    await listener.onUpdated(workspace, 'u1');
    await listener.onRemoved(workspace);

    expect(statistics.recordEntityCreated).toHaveBeenCalledWith('client', 'w1', {}, 'u1');
    expect(statistics.recordEntityUpdated).toHaveBeenCalledWith('client', 'w1', {}, 'u1');
    expect(statistics.recordEntityDeleted).toHaveBeenCalledWith('client', 'w1', undefined);
  });
});
