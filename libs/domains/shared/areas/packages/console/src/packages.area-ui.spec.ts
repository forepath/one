import { createPackagesRoutes } from './packages.area-ui';

describe('createPackagesRoutes', () => {
  it('protects the page with the guards of the application', async () => {
    const guard = () => true;
    const [route] = createPackagesRoutes([guard]);

    expect(route).toMatchObject({ path: 'packages', canActivate: [guard] });
    await expect(route.loadComponent?.()).resolves.toBeDefined();
  });
});
