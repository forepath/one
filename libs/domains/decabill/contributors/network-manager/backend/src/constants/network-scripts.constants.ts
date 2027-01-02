import { NETWORK_MANAGER_APPLY_BIN } from '@decabill/network-manager-api';

import {
  NETWORK_MANAGER_CHANGE_LOCK,
  NETWORK_MANAGER_FIREWALL_FILE,
  NETWORK_MANAGER_FIREWALL_UNIT,
  NETWORK_MANAGER_NETWORK_UNIT,
  NETWORK_MANAGER_PENDING_DIR,
  NETWORK_MANAGER_RECOVER_BIN,
} from './network-manager.constants';

/**
 * Host scripts of the Network Manager (pure builders, exported for tests). Everything Decabill keeps on the host lives
 * in /etc/decabill/network (root only), /usr/local/sbin/decabill-network-apply and two units:
 * - decabill-network.service applies bonds, VLANs, addresses, routes, forwarding and NAT of network.conf after boot,
 * - decabill-firewall.service loads firewall.nft (only when the nftables backend is in use).
 */

export const NETWORK_TOOLING_READY_MARKER = 'NETWORK_TOOLING_READY';

export const NETWORK_TOOLING_REMOVED_MARKER = 'NETWORK_TOOLING_REMOVED';

export const NETWORK_CHANGE_APPLIED_MARKER = 'NETWORK_CHANGE_APPLIED';

export const NETWORK_CHANGE_FAILED_MARKER = 'NETWORK_CHANGE_FAILED';

export const NETWORK_CHANGE_CONFIRMED_MARKER = 'NETWORK_CHANGE_CONFIRMED';

export const NETWORK_CHANGE_ROLLED_BACK_MARKER = 'NETWORK_CHANGE_ROLLED_BACK';

export const NETWORK_CHANGE_BUSY_MARKER = 'NETWORK_CHANGE_BUSY';

/** Printed by the recover script per change it rolled back (`NETWORK_RECOVERED <changeId>`). */
export const NETWORK_RECOVERED_MARKER = 'NETWORK_RECOVERED';

export const NETWORK_SERVICE_UNIT = `[Unit]
Description=Decabill network configuration (bonds, VLANs, addresses, routes, forwarding, NAT)
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=${NETWORK_MANAGER_APPLY_BIN}

[Install]
WantedBy=multi-user.target
`;

export const FIREWALL_SERVICE_UNIT = `[Unit]
Description=Decabill firewall (nftables)
DefaultDependencies=no
Wants=network-pre.target
Before=network-pre.target
After=local-fs.target
ConditionPathExists=${NETWORK_MANAGER_FIREWALL_FILE}

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/sbin/nft -f ${NETWORK_MANAGER_FIREWALL_FILE}

[Install]
WantedBy=sysinit.target
`;

/**
 * Rolls back every unconfirmed change (`<changeId>.pending`) whose rollback timer is gone: after a reboot (transient
 * timers do not survive it) and when the backend finds a stale marker. Waits for the change lock (a running change is
 * never touched), skips changes whose timer or rollback still runs, prints `NETWORK_RECOVERED <changeId>` per change.
 */
export const NETWORK_RECOVER_SCRIPT = `D=${NETWORK_MANAGER_PENDING_DIR}
[ -d "$D" ] || exit 0
exec 8> ${NETWORK_MANAGER_CHANGE_LOCK}
flock -w 120 8 || exit 0
for f in "$D"/*.pending; do
  [ -e "$f" ] || continue
  id="$(basename "$f" .pending)"
  [[ "$id" =~ ^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$ ]] || continue
  systemctl is-active --quiet "decabill-network-rollback-$id.timer" 2> /dev/null && continue
  systemctl is-active --quiet "decabill-network-rollback-$id.service" 2> /dev/null && continue
  if [ -f "$D/$id.rollback.sh" ]; then bash "$D/$id.rollback.sh" > /dev/null 2>&1; else rm -f "$f"; touch "$D/$id.rolledback"; fi
  echo "${NETWORK_RECOVERED_MARKER} $id"
done
exit 0
`;

/** Recover run from the backend: never waits for the change lock (a running change is left alone). */
export const NETWORK_RECOVER_NOW_SCRIPT = NETWORK_RECOVER_SCRIPT.replace(
  'flock -w 120 8 || exit 0',
  'flock -n 8 || exit 0',
);

export const NETWORK_RECOVER_PROGRAM = `#!/bin/bash
# Managed by Decabill (Network Manager): rolls back changes that were never confirmed.
${NETWORK_RECOVER_SCRIPT}`;

/** Boot step: after the firewalls and the network state are up again, roll back what was never confirmed. */
export const NETWORK_RECOVER_UNIT = `[Unit]
Description=Decabill network configuration: roll back unconfirmed changes
After=network.target ufw.service firewalld.service nftables.service ${NETWORK_MANAGER_FIREWALL_UNIT} ${NETWORK_MANAGER_NETWORK_UNIT}
ConditionDirectoryNotEmpty=${NETWORK_MANAGER_PENDING_DIR}

[Service]
Type=oneshot
ExecStart=${NETWORK_MANAGER_RECOVER_BIN}

[Install]
WantedBy=multi-user.target
`;

/** Re-loads the nftables firewall file (rollback of a rule change restores the file first). */
export const NFT_RELOAD_COMMAND = `if nft list table inet decabill > /dev/null 2>&1 && [ -f ${NETWORK_MANAGER_FIREWALL_FILE} ]; then nft -f ${NETWORK_MANAGER_FIREWALL_FILE}; fi`;
