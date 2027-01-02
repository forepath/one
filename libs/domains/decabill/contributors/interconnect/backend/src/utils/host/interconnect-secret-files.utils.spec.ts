import { bgpSecretId, interconnectBgpPasswordFile, interconnectPskFile } from './interconnect-secret-files.utils';

it('interconnect-secret-files.utils builds paths only from checked names', () => {
  const id = 'bbbbbbbb-0000-4000-8000-000000000001';

  expect(interconnectPskFile('dic-0a1b2c3d')).toBe('/etc/decabill/interconnect/psk/dic-0a1b2c3d.key');
  expect(interconnectBgpPasswordFile(id)).toBe(`/etc/decabill/interconnect/secrets/bgp-${bgpSecretId(id)}.pw`);
  expect(() => interconnectPskFile('../x')).toThrow('Invalid interface name');
  expect(() => bgpSecretId('../x')).toThrow('Invalid BGP peer id');
});
