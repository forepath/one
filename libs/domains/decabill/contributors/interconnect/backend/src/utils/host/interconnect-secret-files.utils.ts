import { INTERCONNECT_PSK_DIR, INTERCONNECT_SECRETS_DIR } from '../../constants/host/interconnect-host.constants';
import { isUuid } from '../validation/interconnect-peers.utils';

import { assertInterfaceName } from './interconnect-assertions.utils';

export function interconnectPskFile(interfaceName: string): string {
  assertInterfaceName(interfaceName);

  return `${INTERCONNECT_PSK_DIR}/${interfaceName}.key`;
}

export function interconnectBgpPasswordFile(peerId: string): string {
  return `${INTERCONNECT_SECRETS_DIR}/bgp-${bgpSecretId(peerId)}.pw`;
}

export function bgpSecretId(peerId: string): string {
  if (!isUuid(peerId)) throw new Error('Invalid BGP peer id');

  return peerId.replace(/-/g, '');
}
