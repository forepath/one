import { createWebhooksRoutes } from './notification-delivery.area-ui';

describe('createWebhooksRoutes', () => {
  it('protects the page with the guards of the application', async () => {
    const guard = () => true;
    const [route] = createWebhooksRoutes([guard], {
      environment: () => ({ apiUrl: '/api', basePath: 'admin/webhooks' }),
      eventTexts: [],
    });

    expect(route).toMatchObject({ path: 'webhooks', canActivate: [guard] });
    await expect(route.loadComponent?.()).resolves.toBeDefined();
  });
});
