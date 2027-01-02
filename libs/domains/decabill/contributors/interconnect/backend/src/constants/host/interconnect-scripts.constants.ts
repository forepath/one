import { INTERCONNECT_APPLY_BIN, INTERCONNECT_RUN_DIR } from './interconnect-host.constants';

/**
 * Host scripts of Interconnect (pure builders, exported for tests). Everything lives in /etc/decabill/interconnect
 * (root only), /usr/local/sbin/decabill-interconnect-apply and decabill-interconnect.service. Host changes go through
 * the Network Manager change pipeline (lock, commit-confirm, rollback): {@link buildInterconnectChangeFiles} gives the
 * files, {@link INTERCONNECT_APPLY_COMMAND} the apply / rollback command. Every value written is validated again here
 * (renderers throw on anything unexpected); files travel base64-encoded.
 */

export const INTERCONNECT_TOOLING_READY_MARKER = 'INTERCONNECT_TOOLING_READY';
export const INTERCONNECT_TOOLING_REMOVED_MARKER = 'INTERCONNECT_TOOLING_REMOVED';
export const INTERCONNECT_WIREGUARD_UNAVAILABLE_MARKER = 'INTERCONNECT_WIREGUARD_UNAVAILABLE';
/** `INTERCONNECT_PUBLIC_KEY <base64>` (the private key never leaves the host). */
export const INTERCONNECT_PUBLIC_KEY_MARKER = 'INTERCONNECT_PUBLIC_KEY';
export const INTERCONNECT_FRR_READY_MARKER = 'INTERCONNECT_FRR_READY';
export const INTERCONNECT_FRR_FOREIGN_MARKER = 'INTERCONNECT_FRR_FOREIGN';
export const INTERCONNECT_FRR_UNAVAILABLE_MARKER = 'INTERCONNECT_FRR_UNAVAILABLE';
/** `INTERCONNECT_LINK_FAILED <interface>` on stderr of the apply program. */
export const INTERCONNECT_LINK_FAILED_MARKER = 'INTERCONNECT_LINK_FAILED';

/** Interface name of the WireGuard probe (never matches the `dic-<8 hex>` pattern the apply program manages). */
export const WIREGUARD_PROBE_INTERFACE = 'dic-probe0';
export const WIREGUARD_PROBE_FILE = `${INTERCONNECT_RUN_DIR}/wireguard-probe`;
export const BGP_NEIGHBOR_SECRET_SLOT = '@@DECABILL_BGP_PASSWORD_';

/** Apply (and rollback, after the pipeline restored the files) command of a host change. */
export const INTERCONNECT_APPLY_COMMAND = INTERCONNECT_APPLY_BIN;
