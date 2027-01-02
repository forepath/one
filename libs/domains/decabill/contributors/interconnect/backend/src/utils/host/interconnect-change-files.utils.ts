import { isValidationError, type NetworkChangeFile } from '@decabill/network-manager-api';

import {
  INTERCONNECT_CONF_FILE,
  INTERCONNECT_FRR_FILE,
  INTERCONNECT_POLICY_FILE,
} from '../../constants/host/interconnect-host.constants';
import type { HostDesiredState, InterconnectTransitSecrets } from '../../types/interconnect-host-state.types';
import { validateBgpPassword, validateWireguardKey } from '../validation/interconnect-peers.utils';

import { renderInterconnectConf } from './interconnect-conf.utils';
import { renderFrrConfig } from './interconnect-frr.utils';
import { renderInterconnectPolicy } from './interconnect-policy.utils';
import { interconnectBgpPasswordFile, interconnectPskFile } from './interconnect-secret-files.utils';

/**
 * Files of one host change (Network Manager `applyOwnedChange`): interconnect.conf, policy.nft and the FRR template
 * (deleted when not needed) plus the transit secrets of this change (pre-shared keys, BGP passwords; files of links
 * that are gone are removed by the apply program). Rolling back restores the previous files and re-applies.
 */
export function buildInterconnectChangeFiles(
  state: Pick<HostDesiredState, 'links' | 'addresses' | 'routes' | 'policy' | 'peeringPolicy' | 'frr'> &
    Partial<Pick<HostDesiredState, 'uses' | 'dockerForward'>>,
  secrets: InterconnectTransitSecrets = {},
  options: { hostname?: string } = {},
): NetworkChangeFile[] {
  const files: NetworkChangeFile[] = [
    { path: INTERCONNECT_CONF_FILE, content: renderInterconnectConf(state), mode: '600' },
    { path: INTERCONNECT_POLICY_FILE, content: renderInterconnectPolicy(state), mode: '600' },
    { path: INTERCONNECT_FRR_FILE, content: state.frr ? renderFrrConfig(state.frr, options) : null, mode: '600' },
  ];
  const pskInterfaces = new Set(state.links.filter((link) => link.pskEnabled).map((link) => link.interfaceName));

  for (const [iface, psk] of Object.entries(secrets.psks ?? {})) {
    if (!pskInterfaces.has(iface)) continue;

    const key = validateWireguardKey(psk);

    if (isValidationError(key)) throw new Error(`Invalid pre-shared key for ${iface}`);

    files.push({ path: interconnectPskFile(iface), content: `${key.value}\n`, mode: '600' });
  }

  for (const [peerId, password] of Object.entries(secrets.bgpPasswords ?? {})) {
    const parsed = validateBgpPassword(password);

    if (isValidationError(parsed) || !parsed.value) throw new Error('Invalid BGP password');

    files.push({ path: interconnectBgpPasswordFile(peerId), content: `${parsed.value}\n`, mode: '600' });
  }

  return files;
}

/** Files of the deactivation change: no links, no policy, no FRR (the apply program removes everything it owns). */
export function buildInterconnectTeardownFiles(): NetworkChangeFile[] {
  return buildInterconnectChangeFiles({
    links: [],
    addresses: [],
    routes: [],
    policy: [],
    peeringPolicy: [],
    frr: null,
  });
}
