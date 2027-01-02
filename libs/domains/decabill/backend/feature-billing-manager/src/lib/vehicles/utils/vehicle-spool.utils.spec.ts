import { readVehicleScope } from './vehicle-spool.utils';

describe('readVehicleScope', () => {
  const read = (payload: object) => readVehicleScope({ tenantId: 'acme', payload } as never);

  it('reads one tenant or all', () => {
    expect(read({ tenantFilter: 'acme' })).toEqual({ tenantFilter: 'acme', requestTenantId: 'acme', global: false });
    expect(read({ tenantFilter: null })).toEqual({ tenantFilter: null, requestTenantId: 'acme', global: true });
  });

  it.each([{}, { tenantFilter: '' }, { tenantFilter: 1 }, { tenantFilter: 'x'.repeat(65) }])(
    'ends the job for %j',
    (payload) => {
      expect(() => read(payload)).toThrow('Invalid printout job input');
    },
  );
});
