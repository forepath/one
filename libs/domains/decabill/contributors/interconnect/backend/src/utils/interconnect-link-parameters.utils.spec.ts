import {
  resolveLinkTransport,
  linkMtu,
  linkIsUnencrypted,
  nextPskGeneration,
  rotatePskOnRebuild,
} from './interconnect-link-parameters.utils';
describe('interconnect-link-parameters.utils', () => {
  describe('transport and MTU', () => {
    it('forces WireGuard for external members', () => {
      expect(resolveLinkTransport('vxlan', 'server', 'external')).toBe('wireguard');
      expect(resolveLinkTransport('vxlan', 'server', 'server')).toBe('vxlan');
      expect(resolveLinkTransport('wireguard', 'server', 'server', 'gre')).toBe('gre');
    });

    it('computes link MTUs from defaults, network MTU and underlay', () => {
      expect(linkMtu('wireguard')).toBe(1420);
      expect(linkMtu('gre')).toBe(1476);
      expect(linkMtu('gretap')).toBe(1462);
      expect(linkMtu('vxlan')).toBe(1450);
      expect(linkMtu('wireguard', { underlayMtu: 1450 })).toBe(1390);
      expect(linkMtu('wireguard', { underlayMtu: 1450, family: 'ipv6' })).toBe(1370);
      expect(linkMtu('vxlan', { networkMtu: 1300 })).toBe(1300);
      expect(linkMtu('vxlan', { underlayMtu: 1300 })).toBe(1280);
      expect(linkIsUnencrypted('gretap')).toBe(true);
      expect(linkIsUnencrypted('wireguard')).toBe(false);
    });
  });

  describe('pre-shared key rotation', () => {
    it('starts a generation above everything either end applied', () => {
      expect(nextPskGeneration({ pskGeneration: 2, pskAppliedA: 4, pskAppliedB: 1 })).toBe(5);
    });

    it('rotates on rebuild for server links with a key only', () => {
      const keyed = { pskEnabled: true, pskGeneration: 3, pskAppliedA: 3, pskAppliedB: 3 };

      expect(rotatePskOnRebuild(keyed, 'server', 'server')).toBe(true);
      expect(keyed.pskGeneration).toBe(4);

      const device = { pskEnabled: true, pskGeneration: 3, pskAppliedA: 3, pskAppliedB: 3 };

      expect(rotatePskOnRebuild(device, 'server', 'external')).toBe(false);
      expect(device.pskGeneration).toBe(3);

      const plain = { pskEnabled: false, pskGeneration: 0, pskAppliedA: 0, pskAppliedB: 0 };

      expect(rotatePskOnRebuild(plain, 'server', 'server')).toBe(false);
      expect(plain.pskGeneration).toBe(0);
    });
  });
});
