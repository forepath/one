import {
  isBlank,
  isValidationError,
  validateInterfaceName,
  type ValidationResult,
} from '@decabill/network-manager-api';

import {
  DEFAULT_NETWORK_BOND_MIIMON,
  DEFAULT_NETWORK_BOND_MODE,
  MAX_NETWORK_BOND_MEMBERS,
  MAX_NETWORK_MTU,
  MIN_NETWORK_MTU,
  NETWORK_BOND_HASH_MODES,
  NETWORK_BOND_HASH_POLICIES,
  NETWORK_BOND_LACP_RATES,
  NETWORK_BOND_MODES,
  NETWORK_BOND_NAME_PATTERN,
  NETWORK_BOND_PRIMARY_MODES,
  NETWORK_VLAN_NAME_PATTERN,
  type NetworkBondMode,
} from '../constants/network-manager.constants';
import type {
  NetworkBondHashPolicy,
  NetworkBondInput,
  NetworkBondLacpRate,
  NetworkBondSpec,
  NetworkVlanInput,
  NetworkVlanSpec,
} from '../types/network-entries.types';

function optionalInteger(raw: unknown, min: number, max: number, message: string): ValidationResult<number | null> {
  if (isBlank(raw)) return { value: null };

  const value = typeof raw === 'string' && /^\d{1,6}$/.test(raw.trim()) ? Number.parseInt(raw.trim(), 10) : raw;

  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    return { error: message };
  }

  return { value };
}

export function validateMtu(raw: unknown): ValidationResult<number | null> {
  return optionalInteger(
    raw,
    MIN_NETWORK_MTU,
    MAX_NETWORK_MTU,
    `MTU must be between ${MIN_NETWORK_MTU} and ${MAX_NETWORK_MTU}`,
  );
}

/** Bond name: lower-case letters, digits, `_` and `-`, starting with a letter, at most 15 characters (`bond0`). */
export function validateBondName(raw: unknown): ValidationResult<string> {
  const name = typeof raw === 'string' ? raw.trim() : '';

  return NETWORK_BOND_NAME_PATTERN.test(name)
    ? { value: name }
    : { error: 'Bond names use lower-case letters, digits, _ and - (at most 15 characters, starting with a letter)' };
}

/**
 * Normalizes a bond request: mode (default active-backup), 1 to 8 distinct members, miimon (default 100), and the
 * mode-dependent options (primary member, LACP rate, transmit hash policy), which are refused for other modes.
 */
export function normalizeBond(input: NetworkBondInput): ValidationResult<NetworkBondSpec> {
  const name = validateBondName(input.name);

  if (isValidationError(name)) return name;

  const modeRaw = isBlank(input.mode) ? DEFAULT_NETWORK_BOND_MODE : input.mode;

  if (typeof modeRaw !== 'string' || !(NETWORK_BOND_MODES as readonly string[]).includes(modeRaw)) {
    return { error: `mode must be one of ${NETWORK_BOND_MODES.join(', ')}` };
  }

  const mode = modeRaw as NetworkBondMode;

  if (!Array.isArray(input.members) || input.members.length === 0) {
    return { error: 'A bond needs at least one member' };
  }

  if (input.members.length > MAX_NETWORK_BOND_MEMBERS) {
    return { error: `A bond has at most ${MAX_NETWORK_BOND_MEMBERS} members` };
  }

  const members: string[] = [];

  for (const raw of input.members) {
    const member = validateInterfaceName(raw);

    if (isValidationError(member)) return member;

    if (member.value === name.value) return { error: 'A bond cannot be its own member' };

    if (member.value === 'lo') return { error: 'The loopback interface cannot join a bond' };

    if (members.includes(member.value)) return { error: `${member.value} is listed twice` };

    members.push(member.value);
  }

  const miimon = optionalInteger(input.miimon, 0, 10_000, 'miimon must be between 0 and 10000 ms');

  if (isValidationError(miimon)) return miimon;

  let primary: string | null = null;

  if (!isBlank(input.primary)) {
    if (!NETWORK_BOND_PRIMARY_MODES.includes(mode)) {
      return { error: `A primary member needs the mode ${NETWORK_BOND_PRIMARY_MODES.join(', ')}` };
    }

    const parsed = validateInterfaceName(input.primary);

    if (isValidationError(parsed)) return parsed;

    if (!members.includes(parsed.value)) return { error: 'The primary member must be one of the members' };

    primary = parsed.value;
  }

  let lacpRate: NetworkBondLacpRate | null = null;

  if (!isBlank(input.lacpRate)) {
    if (mode !== '802.3ad') return { error: 'The LACP rate needs the mode 802.3ad' };

    if (
      typeof input.lacpRate !== 'string' ||
      !(NETWORK_BOND_LACP_RATES as readonly string[]).includes(input.lacpRate)
    ) {
      return { error: 'lacpRate must be slow or fast' };
    }

    lacpRate = input.lacpRate as NetworkBondLacpRate;
  }

  let xmitHashPolicy: NetworkBondHashPolicy | null = null;

  if (!isBlank(input.xmitHashPolicy)) {
    if (!NETWORK_BOND_HASH_MODES.includes(mode)) {
      return { error: `A transmit hash policy needs the mode ${NETWORK_BOND_HASH_MODES.join(', ')}` };
    }

    if (
      typeof input.xmitHashPolicy !== 'string' ||
      !(NETWORK_BOND_HASH_POLICIES as readonly string[]).includes(input.xmitHashPolicy)
    ) {
      return { error: `xmitHashPolicy must be one of ${NETWORK_BOND_HASH_POLICIES.join(', ')}` };
    }

    xmitHashPolicy = input.xmitHashPolicy as NetworkBondHashPolicy;
  }

  const mtu = validateMtu(input.mtu);

  if (isValidationError(mtu)) return mtu;

  return {
    value: {
      name: name.value,
      mode,
      members,
      miimon: miimon.value ?? DEFAULT_NETWORK_BOND_MIIMON,
      primary,
      lacpRate,
      xmitHashPolicy,
      mtu: mtu.value,
    },
  };
}

/** Normalizes a VLAN request: parent interface, id 1..4094, name (default `<parent>.<id>`, at most 15 characters). */
export function normalizeVlan(input: NetworkVlanInput): ValidationResult<NetworkVlanSpec> {
  const parent = validateInterfaceName(input.parent);

  if (isValidationError(parent)) return parent;

  if (parent.value === 'lo') return { error: 'VLAN tagging needs an Ethernet-type interface' };

  const vlanId = optionalInteger(input.vlanId, 1, 4094, 'The VLAN id must be between 1 and 4094');

  if (isValidationError(vlanId)) return vlanId;

  if (vlanId.value === null) return { error: 'The VLAN id must be between 1 and 4094' };

  let name = `${parent.value}.${vlanId.value}`;

  if (!isBlank(input.name)) {
    name = typeof input.name === 'string' ? input.name.trim() : '';
  } else if (name.length > 15) {
    return { error: `The name ${name} is longer than 15 characters: choose a shorter name` };
  }

  if (!NETWORK_VLAN_NAME_PATTERN.test(name) || name === parent.value) {
    return { error: 'VLAN names use letters, digits, _, . and - (at most 15 characters)' };
  }

  const mtu = validateMtu(input.mtu);

  if (isValidationError(mtu)) return mtu;

  return { value: { name, parent: parent.value, vlanId: vlanId.value, mtu: mtu.value } };
}
