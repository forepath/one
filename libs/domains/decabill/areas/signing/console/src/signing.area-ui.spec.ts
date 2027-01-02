import signing, { createSigningKeysRoutes, createVerifyRoutes } from './signing.area-ui';

describe('console part of the area signing', () => {
  it('names its settings', () => {
    expect(signing).toMatchObject({ key: 'signing', kind: 'area' });
    expect(Object.keys(signing.labels?.settings ?? {})).toEqual([
      'DOCUMENT_PLATFORM_KEY_ROTATION_DAYS',
      'DOCUMENT_SIGNER_KEY_VALIDITY_DAYS',
    ]);
  });

  it('protects the keys with the guards of the application', async () => {
    const guard = () => true;
    const [route] = createSigningKeysRoutes([guard]);

    expect(route).toMatchObject({ path: 'administration/documents/signing-keys', canActivate: [guard] });
    await expect(route.loadComponent?.()).resolves.toBeDefined();
  });

  it('lets everybody check a document', async () => {
    const [route] = createVerifyRoutes();

    expect(route.path).toBe('verify');
    expect(route.canActivate).toBeUndefined();
    await expect(route.loadComponent?.()).resolves.toBeDefined();
  });
});
