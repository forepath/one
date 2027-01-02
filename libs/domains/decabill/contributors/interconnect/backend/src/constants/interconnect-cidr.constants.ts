import { type NetworkFamily } from '@decabill/network-manager-api';

export const FAMILY_BITS: Readonly<Record<NetworkFamily, number>> = { ipv4: 32, ipv6: 128 };
