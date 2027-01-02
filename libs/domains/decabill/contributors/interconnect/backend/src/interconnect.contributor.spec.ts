import { HOST_TUNNELS, NETWORK_INTERFACE_OWNERS } from '@decabill/network-manager-api';
import { getMetadataArgsStorage } from 'typeorm';

import interconnect from './interconnect.contributor';
import { InterconnectHostUsageService } from './services/links/interconnect-host-usage.service';

describe('Interconnect', () => {
  const contributed = interconnect.contributes ?? [];

  it('needs Network on the same service', () => {
    expect(interconnect.requires).toEqual([{ key: 'network-manager', version: 1, condition: 'same-service' }]);
  });

  it('tells Network which interfaces and tunnels are its own', () => {
    expect(contributed).toContainEqual(NETWORK_INTERFACE_OWNERS({ prefix: 'dic-', label: 'Interconnect' }));
    expect(contributed).toContainEqual(HOST_TUNNELS(InterconnectHostUsageService));
  });

  it('knows all its tables, each with the tenant', () => {
    const entities = interconnect.entities as unknown[];
    const storage = getMetadataArgsStorage();

    expect(
      storage.tables
        .filter(({ target }) => entities.includes(target))
        .map(({ name }) => name)
        .sort(),
    ).toEqual([
      'billing_interconnect_bgp_peers',
      'billing_interconnect_changes',
      'billing_interconnect_links',
      'billing_interconnect_members',
      'billing_interconnect_network_uses',
      'billing_interconnect_networks',
      'billing_interconnect_peerings',
      'billing_interconnect_policy_rules',
      'billing_interconnect_subnets',
      'billing_interconnect_summaries',
      'billing_interconnect_ula',
    ]);
    expect(
      storage.columns.filter(({ target, options }) => entities.includes(target) && options.name === 'tenant_id'),
    ).toHaveLength(11);
  });
});
