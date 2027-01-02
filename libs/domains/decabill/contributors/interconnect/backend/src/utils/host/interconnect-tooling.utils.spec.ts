import {
  INTERCONNECT_APPLY_PROGRAM,
  INTERCONNECT_SERVICE_UNIT,
} from '../../constants/host/interconnect-apply-program.constants';
import { INTERCONNECT_FRR_FOREIGN_MARKER } from '../../constants/host/interconnect-scripts.constants';
import { bashSyntaxError } from '../../testing/interconnect-bash.testing';
import { HOST_PUBLIC_KEY } from '../../testing/interconnect-detect.testing';

import {
  buildInterconnectInstallScript,
  buildFrrInstallScript,
  buildInterconnectUninstallScript,
  buildWireguardProbeScript,
  parseInterconnectPublicKey,
} from './interconnect-tooling.utils';
describe('interconnect-tooling.utils', () => {
  it('builds syntactically valid scripts', () => {
    for (const script of [
      INTERCONNECT_APPLY_PROGRAM,
      buildInterconnectInstallScript(),
      buildFrrInstallScript(),
      buildInterconnectUninstallScript(),
      buildWireguardProbeScript(),
      buildWireguardProbeScript({ force: true }),
    ]) {
      expect(bashSyntaxError(script)).toBeNull();
    }
  });

  it('installs WireGuard tooling with a host-generated key and probes WireGuard', () => {
    const script = buildInterconnectInstallScript();

    expect(script).toContain('flock -w');
    expect(script).toContain('cloud-init status --wait');
    expect(script).toContain('pkg_install wireguard-tools');
    expect(script).toContain('wg genkey');
    expect(script).toContain('umask 077');
    expect(script).toContain('INTERCONNECT_PUBLIC_KEY $(wg pubkey');
    expect(script).toContain('ip link add dev dic-probe0 type wireguard');
    expect(script).toContain('INTERCONNECT_WIREGUARD_UNAVAILABLE');
    expect(script).toContain('INTERCONNECT_TOOLING_READY');
    expect(script).toContain('systemctl enable decabill-interconnect.service');
    // The private key is never printed.
    expect(script).not.toMatch(/cat [^\n]*private\.key/);
    expect(INTERCONNECT_SERVICE_UNIT).toContain('After=network-online.target decabill-network.service');
  });

  it('installs FRR on demand and refuses foreign configurations', () => {
    const script = buildFrrInstallScript();

    expect(script).toContain('pkg_install frr');
    expect(script).toContain('ospfd bgpd bfdd');
    expect(script).toContain(INTERCONNECT_FRR_FOREIGN_MARKER);
  });

  it('uninstalls everything it owns', () => {
    const script = buildInterconnectUninstallScript();

    expect(script).toContain('nft delete table inet decabill_ic');
    expect(script).toContain('ip link del dev "$IF"');
    expect(script).toContain('INTERCONNECT_TOOLING_REMOVED');
    expect(script).toContain('frr) [ $FRR_OURS = 1 ]');
  });

  it('parses the public key marker', () => {
    expect(
      parseInterconnectPublicKey(`log\nINTERCONNECT_PUBLIC_KEY ${HOST_PUBLIC_KEY}\nINTERCONNECT_TOOLING_READY`),
    ).toBe(HOST_PUBLIC_KEY);
    expect(parseInterconnectPublicKey('INTERCONNECT_PUBLIC_KEY nope')).toBeNull();
    expect(parseInterconnectPublicKey(undefined)).toBeNull();
  });
});
