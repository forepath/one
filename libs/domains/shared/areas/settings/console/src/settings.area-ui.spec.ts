import { createSettingsRoutes } from './settings.area-ui';

describe('createSettingsRoutes', () => {
  it('has one page that the application protects', async () => {
    const guard = () => true;
    const [route, ...others] = createSettingsRoutes([guard], 'system-settings');

    expect(others).toEqual([]);
    expect(route).toMatchObject({ path: 'system-settings', canActivate: [guard] });
    await expect(route.loadComponent?.()).resolves.toBeDefined();
  });
});
