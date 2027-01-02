import { frr } from '../../testing/interconnect-host-states.testing';

import { renderFrrConfig } from './interconnect-frr.utils';
describe('interconnect-frr.utils', () => {
  describe('renderFrrConfig', () => {
    it('renders OSPF, BGP with prefix lists and a password placeholder', () => {
      const config = renderFrrConfig(frr, { hostname: 'gw-1' });

      expect(config.split('\n')[0]).toBe('! managed by decabill interconnect');
      expect(config).toContain('hostname gw-1');
      expect(config).toContain('ip prefix-list DECABILL-IC-REJECT seq 5 deny 0.0.0.0/0\n');
      expect(config).toContain('ip prefix-list DECABILL-IC-REJECT seq 10 deny 10.0.0.0/16 le 32');
      expect(config).toContain('ipv6 prefix-list DECABILL-IC-REJECT-V6 seq 5 deny ::/0');
      expect(config).toContain('ip prefix-list DECABILL-IC-OUT seq 15 permit 10.200.3.0/24');
      expect(config).toContain('ip prefix-list DECABILL-IC-OUT seq 20 permit 10.30.0.0/24');
      expect(config).toContain(
        'route-map DECABILL-IC-ANNOUNCE permit 10\n match ip address prefix-list DECABILL-IC-ANNOUNCE-1\n set metric 100',
      );
      expect(config).toContain('ip protocol ospf route-map DECABILL-IC-IMPORT');
      expect(config).toContain(
        'interface dic-0a1b2c3d\n ip ospf area 0.0.0.0\n ip ospf network point-to-point\n ip ospf cost 10\n ip ospf bfd',
      );
      expect(config).toContain(
        'router ospf\n ospf router-id 10.200.3.3\n passive-interface default\n no passive-interface dic-0a1b2c3d',
      );
      expect(config).toContain('router bgp 4200000000');
      expect(config).toContain(' neighbor 192.0.2.1 remote-as 65001');
      expect(config).toContain(
        ' neighbor 192.0.2.1 password @@DECABILL_BGP_PASSWORD_bbbbbbbb000040008000000000000001@@',
      );
      expect(config).toContain(' neighbor 192.0.2.1 bfd');
      expect(config).toContain('  neighbor 192.0.2.1 prefix-list DECABILL-IC-REJECT in');
      expect(config).toContain('  neighbor 192.0.2.1 prefix-list DECABILL-IC-OUT out');
      expect(config).toContain('  aggregate-address 10.200.3.0/24 summary-only');
      expect(config.trimEnd().endsWith('end')).toBe(true);
    });

    it('omits BGP without neighbors and rejects bad values', () => {
      const config = renderFrrConfig({ ...frr, bgpNeighbors: [], announced: [] });

      expect(config).not.toContain('router bgp');
      expect(config).not.toContain('redistribute kernel');
      expect(renderFrrConfig(frr, { hostname: 'bad host' })).not.toContain('hostname');
      expect(() => renderFrrConfig({ ...frr, ospfArea: '0.0.0.0\nrouter bgp 1' })).toThrow();
      expect(() => renderFrrConfig({ ...frr, routerId: 'fd00::1' })).toThrow();
      expect(() => renderFrrConfig({ ...frr, ospfInterfaces: [{ interface: 'eth0', cost: 1 }] })).toThrow();
      expect(() =>
        renderFrrConfig({ ...frr, bgpNeighbors: [{ ...frr.bgpNeighbors[0], address: '192.0.2.1 password x' }] }),
      ).toThrow();
      expect(() => renderFrrConfig({ ...frr, bgpNeighbors: [{ ...frr.bgpNeighbors[0], id: '../../x' }] })).toThrow();
      expect(
        renderFrrConfig({ ...frr, bgpNeighbors: [{ ...frr.bgpNeighbors[0], description: 'x\nrouter' }] }),
      ).not.toContain('description');
    });
  });

  it('redistributes device addresses into OSPF but not to BGP neighbors', () => {
    const config = renderFrrConfig({ ...frr, announced: [{ cidr: '10.200.3.4/32', metric: 100 }] });

    expect(config).toContain('ip prefix-list DECABILL-IC-ANNOUNCE-1 seq 5 permit 10.200.3.4/32');
    expect(config).toContain('redistribute kernel route-map DECABILL-IC-ANNOUNCE');
    expect(config).not.toMatch(/DECABILL-IC-OUT seq \d+ permit 10\.200\.3\.4/);
  });
});
