import output, { createOutputRoutes } from './output.area-ui';

describe('console part of the area output', () => {
  it('names its settings', () => {
    expect(output).toMatchObject({ key: 'output', kind: 'area' });
    expect(Object.keys(output.labels?.settings ?? {})).toEqual([
      'BILLING_DEFAULT_POSTAL_PROVIDER',
      'BILLING_POSTAL_COVER_PAGE',
      'BILLING_POSTAL_ADDRESS_POSITION',
      'BILLING_SPOOLER_RETENTION_DAYS',
      'SPOOLER_COORDINATOR_INTERVAL',
    ]);
  });

  it('protects the jobs with the guards of the application', async () => {
    const guard = () => true;
    const [route] = createOutputRoutes([guard]);

    expect(route).toMatchObject({ path: 'administration/spooler', canActivate: [guard] });
    await expect(route.loadComponent?.()).resolves.toBeDefined();
  });
});
