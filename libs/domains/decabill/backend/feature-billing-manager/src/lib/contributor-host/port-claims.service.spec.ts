import type { PortClaim } from '@forepath/decabill/backend/util-contributor-host';

import { PortClaimsService } from './port-claims.service';

describe('PortClaimsService', () => {
  const sourceOf = (list: (serviceId: string) => PortClaim[]) => ({
    listPortClaims: async (serviceId: string): Promise<PortClaim[]> => list(serviceId),
  });

  it('lists the claims of the others only', async () => {
    const service = new PortClaimsService();

    service.register(
      'interconnect',
      sourceOf((id) => [{ protocol: 'udp', from: 51820, to: 51820, label: `Interconnect ${id}` }]),
    );
    service.register(
      'application-store',
      sourceOf(() => [{ protocol: 'tcp', from: 25, to: 25, label: 'mail' }]),
    );

    expect(await service.listClaimsOfOthers('application-store', 'item-1')).toEqual([
      { protocol: 'udp', from: 51820, to: 51820, label: 'Interconnect item-1' },
    ]);
    expect(await service.listClaimsOfOthers('backup-manager', 'item-1')).toHaveLength(2);
  });

  it('refuses names that are no keys', () => {
    expect(() =>
      new PortClaimsService().register(
        'Not Valid',
        sourceOf(() => []),
      ),
    ).toThrow('not a valid key');
  });
});
