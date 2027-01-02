import { navigationUi } from '@forepath/decabill/frontend/util-contributor-host';
import { listContributions } from '@forepath/shared/frontend/util-contributor-ui';

import { listAdminNavGroups } from './labels/navigation.labels';
import platform from './platform.area-ui';

describe('platform', () => {
  it('brings its name and the pages of the application itself', () => {
    const [navigation] = listContributions(platform, navigationUi).map((part) => part());

    expect(platform.displayName()).toBe('Platform');
    expect(navigation.account?.map(({ item }) => item.navKey)).toEqual(['security', 'tokens', 'apps']);
    expect(navigation.admin?.every(({ group }) => group === 'system')).toBe(true);
  });

  it('has every group once', () => {
    const keys = listAdminNavGroups().map(({ key }) => key);

    expect(new Set(keys).size).toBe(keys.length);
  });
});
