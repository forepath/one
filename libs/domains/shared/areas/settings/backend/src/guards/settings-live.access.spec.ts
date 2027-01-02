import type { LiveViewer } from '@forepath/shared/backend/util-live';

import type { SettingsPermissions } from '../types/settings-area.types';

import { SettingsLiveAccess } from './settings-live.access';

describe('SettingsLiveAccess', () => {
  const access = new SettingsLiveAccess({
    canWatch: ({ roles }: LiveViewer) => roles.includes('admin'),
  } as unknown as SettingsPermissions);

  it('follows the rule of the product', () => {
    expect(access.canReadAll({ roles: ['admin'] } as unknown as LiveViewer)).toBe(true);
    expect(access.canReadAll({ roles: ['user'] } as unknown as LiveViewer)).toBe(false);
  });

  it('gives nobody single settings', async () => {
    await expect(access.readersOf()).resolves.toEqual(new Map());
  });
});
