import { SETTINGS, SETTINGS_STORE } from '@forepath/settings-api';
import { describeController } from '@forepath/shared/backend/util-access';

import { SettingsController } from './controllers/settings.controller';
import { createSettingsArea } from './settings.area';
import { FakePermissions } from './testing/settings.testing';

describe('createSettingsArea', () => {
  const mark = jest.fn();
  const area = createSettingsArea({
    controllerPath: 'admin/settings',
    decorators: [mark],
    scope: 'settings:admin',
    catalog: { definitions: [], listCategories: () => [] },
    table: { entity: class Row {}, hasTenants: true },
    permissions: FakePermissions,
    notices: class Notices {
      settingUpdated = (): void => undefined;
      settingReset = (): void => undefined;
    },
  });

  it('gives the routes the path and the rights of the product', () => {
    expect(mark).toHaveBeenCalledWith(SettingsController);
    expect(describeController(SettingsController).map(({ route }) => route)).toEqual([
      'GET /admin/settings',
      'PUT /admin/settings/:settingKey',
      'DELETE /admin/settings/:settingKey',
    ]);
  });

  it('offers the settings and their store, and is live with the permission of the product', () => {
    expect(area.provides?.map(({ token }) => token)).toEqual(expect.arrayContaining([SETTINGS, SETTINGS_STORE]));
    expect(area.live).toEqual([expect.objectContaining({ area: 'settings', scope: 'settings:admin' })]);
  });
});
