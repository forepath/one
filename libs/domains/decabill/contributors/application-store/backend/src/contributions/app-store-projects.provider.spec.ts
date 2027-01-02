import { AppStoreProjectsProvider } from './app-store-projects.provider';

describe('AppStoreProjectsProvider', () => {
  it('asks the store for the owner of a project', async () => {
    const api = { ownsProject: jest.fn().mockResolvedValue(true) };

    await expect(
      new AppStoreProjectsProvider(api as never).ownsProject('item-1', 'decabill-wiki', ['a']),
    ).resolves.toBe(true);
    expect(api.ownsProject).toHaveBeenCalledWith('item-1', 'decabill-wiki', ['a']);
  });
});
