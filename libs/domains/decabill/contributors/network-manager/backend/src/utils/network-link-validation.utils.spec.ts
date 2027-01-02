import { isValidationError } from '@decabill/network-manager-api';

import type { NetworkBondSpec } from '../types/network-entries.types';

import { normalizeBond, normalizeVlan } from './network-link-validation.utils';

const BOND: NetworkBondSpec = {
  name: 'bond1',
  mode: 'active-backup',
  members: ['dummy0', 'dummy1'],
  miimon: 100,
  primary: 'dummy0',
  lacpRate: null,
  xmitHashPolicy: null,
  mtu: null,
};

function error(result: { error: string } | { value: unknown }): string | null {
  return isValidationError(result) ? result.error : null;
}

describe('validation of bonds and VLANs', () => {
  describe('validation', () => {
    it('normalizes a bond with defaults (active-backup, miimon 100)', () => {
      expect(normalizeBond({ name: 'bond1', members: ['dummy0', ' dummy1 '] })).toEqual({
        value: { ...BOND, primary: null },
      });
      expect(
        normalizeBond({
          name: 'bond2',
          mode: '802.3ad',
          members: ['eth1', 'eth2'],
          miimon: '200',
          lacpRate: 'fast',
          xmitHashPolicy: 'layer3+4',
          mtu: 9000,
        }),
      ).toEqual({
        value: {
          name: 'bond2',
          mode: '802.3ad',
          members: ['eth1', 'eth2'],
          miimon: 200,
          primary: null,
          lacpRate: 'fast',
          xmitHashPolicy: 'layer3+4',
          mtu: 9000,
        },
      });
    });

    it('refuses unsafe names, empty / duplicate members and options of other modes', () => {
      expect(error(normalizeBond({ name: 'Bond;rm', members: ['eth1'] }))).toMatch(/Bond names/);
      expect(error(normalizeBond({ name: 'bond0.1', members: ['eth1'] }))).toMatch(/Bond names/);
      expect(error(normalizeBond({ name: 'a'.repeat(16), members: ['eth1'] }))).toMatch(/Bond names/);
      expect(error(normalizeBond({ name: 'bond1', members: [] }))).toMatch(/at least one member/);
      expect(error(normalizeBond({ name: 'bond1', members: ['eth1', 'eth1'] }))).toMatch(/twice/);
      expect(error(normalizeBond({ name: 'bond1', members: ['eth1 x'] }))).toBe('Invalid interface name');
      expect(error(normalizeBond({ name: 'bond1', members: ['bond1'] }))).toMatch(/own member/);
      expect(error(normalizeBond({ name: 'bond1', mode: 'fastest', members: ['eth1'] }))).toMatch(/mode must be/);
      expect(error(normalizeBond({ name: 'bond1', mode: '802.3ad', members: ['eth1'], primary: 'eth1' }))).toMatch(
        /primary member needs/,
      );
      expect(error(normalizeBond({ name: 'bond1', members: ['eth1'], primary: 'eth2' }))).toMatch(/one of the members/);
      expect(error(normalizeBond({ name: 'bond1', members: ['eth1'], lacpRate: 'fast' }))).toMatch(/802.3ad/);
      expect(error(normalizeBond({ name: 'bond1', members: ['eth1'], xmitHashPolicy: 'layer2' }))).toMatch(
        /transmit hash policy needs/,
      );
      expect(
        error(normalizeBond({ name: 'bond1', mode: 'balance-xor', members: ['eth1'], xmitHashPolicy: 'l7' })),
      ).toMatch(/xmitHashPolicy/);
      expect(error(normalizeBond({ name: 'bond1', members: ['eth1'], mtu: 100 }))).toMatch(/MTU/);
      expect(error(normalizeBond({ name: 'bond1', members: ['eth1'], miimon: -1 }))).toMatch(/miimon/);
    });

    it('normalizes a VLAN (default name <parent>.<id>) and refuses invalid ids and long names', () => {
      expect(normalizeVlan({ parent: 'eth0', vlanId: 100 })).toEqual({
        value: { name: 'eth0.100', parent: 'eth0', vlanId: 100, mtu: null },
      });
      expect(normalizeVlan({ parent: 'dic-0a1b2c3d', vlanId: 7, name: 'tenant7', mtu: 1400 })).toEqual({
        value: { name: 'tenant7', parent: 'dic-0a1b2c3d', vlanId: 7, mtu: 1400 },
      });
      expect(error(normalizeVlan({ parent: 'eth0', vlanId: 0 }))).toMatch(/between 1 and 4094/);
      expect(error(normalizeVlan({ parent: 'eth0', vlanId: 4095 }))).toMatch(/between 1 and 4094/);
      expect(error(normalizeVlan({ parent: 'eth0' }))).toMatch(/between 1 and 4094/);
      expect(error(normalizeVlan({ parent: 'dic-0a1b2c3d', vlanId: 4000 }))).toMatch(/longer than 15/);
      expect(error(normalizeVlan({ parent: 'eth0', vlanId: 5, name: 'x;y' }))).toMatch(/VLAN names/);
      expect(error(normalizeVlan({ parent: 'eth0', vlanId: 5, name: 'eth0' }))).toMatch(/VLAN names/);
      expect(error(normalizeVlan({ parent: 'lo', vlanId: 5 }))).toMatch(/Ethernet-type/);
    });
  });
});
