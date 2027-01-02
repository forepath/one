import { NETWORK_IPS_PROTECTION_KEYS } from './network-ips.constants';
import { NETWORK_IPS_MANUAL_KEY } from './network-ips.constants';

export const SET_KEYS: readonly string[] = [...NETWORK_IPS_PROTECTION_KEYS, NETWORK_IPS_MANUAL_KEY];
