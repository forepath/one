import { CONTAINER_PROJECT_OWNERS } from '@decabill/container-manager-api';

import { APPLICATION_STORE_CONTAINERS_AREA, AppStoreProjectOwners } from './application-store-containers.area';

describe('APPLICATION_STORE_CONTAINERS_AREA', () => {
  it('tells Containers which projects are in use', () => {
    expect(APPLICATION_STORE_CONTAINERS_AREA.key).toBe('application-store');
    expect(APPLICATION_STORE_CONTAINERS_AREA.contributes?.map(({ type, value }) => [type, value])).toEqual([
      [CONTAINER_PROJECT_OWNERS.id, AppStoreProjectOwners],
    ]);
  });

  it('asks the store for the owner of a project', async () => {
    const api = { ownsProject: jest.fn().mockResolvedValue(true) };

    await expect(new AppStoreProjectOwners(api as never).ownsProject('item-1', 'decabill-wiki', ['a'])).resolves.toBe(
      true,
    );
    expect(api.ownsProject).toHaveBeenCalledWith('item-1', 'decabill-wiki', ['a']);
  });
});
