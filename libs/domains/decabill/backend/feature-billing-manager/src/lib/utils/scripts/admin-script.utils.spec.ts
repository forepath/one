import { assertAdminScript } from './admin-script.utils';

describe('assertAdminScript', () => {
  it('accepts scripts that an administrator wrote', () => {
    expect(() =>
      assertAdminScript({ id: 's-1', isIntegrated: false, provisioningMode: 'simple', moduleKey: null }),
    ).not.toThrow();
  });

  it.each([
    { isIntegrated: true, provisioningMode: 'simple' as const },
    { isIntegrated: false, provisioningMode: 'module' as const },
  ])('refuses scripts of a stack: %j', (script) => {
    expect(() => assertAdminScript({ id: 's-1', moduleKey: 'acme', ...script })).toThrow(
      'script s-1 is integrated; offer it as the integrated option acme',
    );
  });
});
