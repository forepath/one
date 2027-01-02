import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { CapabilitiesService } from './capabilities.service';

describe('CapabilitiesService', () => {
  const contributions = jest.fn();
  const tenants = {
    isGlobalViewsAllowed: (tenantId: string) => tenantId === 'default',
    getConfiguredTenants: () => ['default', 'acme'],
  };
  const service = new CapabilitiesService({ contributions } as never, tenants as never);

  beforeEach(() => contributions.mockReturnValue([]));

  it('answers with the same fields in the same order as always', () => {
    expect(Object.keys(service.getCapabilities())).toEqual([
      'datevExportEnabled',
      'unifiedExportAllowed',
      'globalViewsAllowed',
      'viewableTenants',
      'fileSigningEnabled',
      'accountingEnabled',
      'accountingGlobalAccess',
      'accountingCountry',
      'accountingMissingPrerequisites',
      'einvoiceFormats',
      'einvoiceDefaultFormat',
      'postalDelivery',
    ]);
  });

  it('asks every area about the current tenant', () => {
    const [datev, files] = [
      jest.fn().mockReturnValue({ datevExportEnabled: true }),
      jest.fn().mockReturnValue({ fileSigningEnabled: false }),
    ];

    contributions.mockReturnValue([{ value: { listCapabilities: datev } }, { value: { listCapabilities: files } }]);

    expect(runWithTenantId('acme', () => service.getCapabilities())).toMatchObject({
      datevExportEnabled: true,
      fileSigningEnabled: false,
    });
    expect(datev).toHaveBeenCalledWith('acme');
    expect(files).toHaveBeenCalledWith('acme');
  });

  it.each([
    ['default', { globalViewsAllowed: true, viewableTenants: ['default', 'acme'] }],
    ['acme', { globalViewsAllowed: false, viewableTenants: ['acme'] }],
  ])('lists the tenants that %s may see', (tenantId, expected) => {
    expect(runWithTenantId(tenantId, () => service.getCapabilities())).toMatchObject(expected);
  });
});
