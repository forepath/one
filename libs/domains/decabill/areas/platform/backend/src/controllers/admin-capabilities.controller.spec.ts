import 'reflect-metadata';

import { USERS_ROLES_KEY } from '@forepath/shared/backend/util-access';

import { AdminCapabilitiesController } from './admin-capabilities.controller';

describe('AdminCapabilitiesController', () => {
  it('passes on what is switched on', () => {
    const capabilities = { datevExportEnabled: true };
    const controller = new AdminCapabilitiesController({ getCapabilities: () => capabilities } as never);

    expect(controller.getCapabilities()).toBe(capabilities);
  });

  it('is for administrators and managers', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminCapabilitiesController)).toEqual(['admin', 'manager']);
  });
});
