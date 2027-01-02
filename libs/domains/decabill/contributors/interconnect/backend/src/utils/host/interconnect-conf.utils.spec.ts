import { INTERCONNECT_PSK_DIR } from '../../constants/host/interconnect-host.constants';
import { PEER_PUBLIC_KEY } from '../../testing/interconnect-detect.testing';
import { state, greLink, wgLink, vxlanLink } from '../../testing/interconnect-host-states.testing';
import { type HostLinkState } from '../../types/interconnect-host-state.types';

import { renderInterconnectConf } from './interconnect-conf.utils';
describe('interconnect-conf.utils', () => {
  describe('renderInterconnectConf', () => {
    it('renders links, addresses and routes of known interfaces only', () => {
      expect(renderInterconnectConf({ ...state, links: [...state.links, greLink] }).split('\n')).toEqual([
        '# Managed by Decabill (Interconnect). Changes made here are overwritten.',
        'wg dic-0a1b2c3d 51820 1390',
        `psk dic-0a1b2c3d ${INTERCONNECT_PSK_DIR}/dic-0a1b2c3d.key`,
        `peer dic-0a1b2c3d ${PEER_PUBLIC_KEY} 10.0.0.3:51821 10.200.3.2/32,10.30.0.0/24 25`,
        'vxlan dic-4e5f6a7b 4242 10.0.0.2 10.0.0.4 51830 1400',
        'gre dic-99887766 2001:db8:1::1 2001:db8:2::1 42 1476',
        'addr dic-0a1b2c3d 10.200.3.1/32',
        'addr dic-4e5f6a7b 10.200.3.1/32',
        'route 10.200.3.2/32 dic-0a1b2c3d 10',
        'route 10.30.0.0/24 dic-0a1b2c3d 100',
        '',
      ]);
    });

    it('marks Docker hosts with links for DOCKER-USER (never without links)', () => {
      expect(renderInterconnectConf({ ...state, dockerForward: true }).split('\n')).toContain('docker-forward');
      expect(renderInterconnectConf({ ...state, dockerForward: false })).not.toContain('docker-forward');
      expect(renderInterconnectConf({ links: [], addresses: [], routes: [], dockerForward: true })).not.toContain(
        'docker-forward',
      );
    });

    it('renders roaming peers, IPv6 endpoints and host name endpoints', () => {
      const roaming = {
        ...wgLink,
        pskEnabled: false,
        listenPort: null,
        wireguard: { ...wgLink.wireguard!, endpoint: null },
      };

      expect(renderInterconnectConf({ links: [roaming], addresses: [], routes: [] })).toContain(
        `wg dic-0a1b2c3d - 1390\npeer dic-0a1b2c3d ${PEER_PUBLIC_KEY} - 10.200.3.2/32,10.30.0.0/24 25`,
      );
      expect(
        renderInterconnectConf({
          links: [{ ...wgLink, wireguard: { ...wgLink.wireguard!, endpoint: '[2001:DB8::1]:51821' } }],
          addresses: [],
          routes: [],
        }),
      ).toContain(' [2001:db8::1]:51821 ');
      expect(
        renderInterconnectConf({
          links: [{ ...wgLink, wireguard: { ...wgLink.wireguard!, endpoint: 'VPN.example.com:51821' } }],
          addresses: [],
          routes: [],
        }),
      ).toContain(' vpn.example.com:51821 ');
    });

    it.each([
      ['interface name', { ...wgLink, interfaceName: 'dic-0a1b2c3d;id' }],
      ['interface prefix', { ...wgLink, interfaceName: 'eth0' }],
      ['public key', { ...wgLink, wireguard: { ...wgLink.wireguard!, publicKey: '$(reboot)' } }],
      ['endpoint', { ...wgLink, wireguard: { ...wgLink.wireguard!, endpoint: '10.0.0.3:51821 ;id' } }],
      ['allowed IP', { ...wgLink, wireguard: { ...wgLink.wireguard!, allowedIps: ['10.0.0.0/8,0.0.0.0/0 x'] } }],
      ['MTU', { ...wgLink, mtu: 100 }],
      ['port', { ...wgLink, listenPort: 70000 }],
      ['VNI', { ...vxlanLink, vni: 0 }],
      ['VXLAN endpoint', { ...vxlanLink, remote: '10.0.0.0/24' }],
      ['mixed families', { ...vxlanLink, remote: '2001:db8::1' }],
      ['GRE key', { ...greLink, greKey: -1 }],
      ['missing peer', { ...wgLink, wireguard: null }],
    ])('rejects an invalid %s', (_label, link) => {
      expect(() => renderInterconnectConf({ links: [link as HostLinkState], addresses: [], routes: [] })).toThrow();
    });

    it('rejects duplicate interfaces, bad routes and the default route', () => {
      expect(() => renderInterconnectConf({ links: [wgLink, wgLink], addresses: [], routes: [] })).toThrow();
      expect(() =>
        renderInterconnectConf({
          links: [wgLink],
          addresses: [],
          routes: [{ destination: '0.0.0.0/0', interface: 'dic-0a1b2c3d', metric: 10 }],
        }),
      ).toThrow();
      expect(() =>
        renderInterconnectConf({
          links: [wgLink],
          addresses: [],
          routes: [{ destination: '10.1.0.0/16', interface: 'dic-0a1b2c3d', metric: 0 }],
        }),
      ).toThrow();
    });
  });
});
