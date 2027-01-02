import { SWARM_VOLUMES_DIR } from '../../constants/container-swarm-volumes.constants';
import {
  SWARM_DATA_PORT,
  SWARM_GUARD_FILE,
  SWARM_GUARD_TABLE,
  SWARM_GUARD_UNIT,
  SWARM_HOST_DIR,
  SWARM_MARKER_FILE,
} from '../../constants/container-swarm.constants';
import { SWARM_EXISTS_EXIT_CODE } from '../../constants/swarm-exit-codes.constants';
import { LIVE_TASK_STATES, SWARM_ID_PATTERN, SWARM_MTU_OPTION } from '../../constants/swarm-tasks.constants';

import { integer } from './swarm-script-values.utils';

/**
 * Docker listens for overlay traffic on every address of the server and does not authenticate it: outside the
 * Interconnect interfaces the port is closed, also after a reboot and without an active firewall.
 */
function guardLines(): string[] {
  const table = [
    `table inet ${SWARM_GUARD_TABLE} {}`,
    `delete table inet ${SWARM_GUARD_TABLE}`,
    `table inet ${SWARM_GUARD_TABLE} {`,
    '  chain input {',
    '    type filter hook input priority 9; policy accept;',
    // No wildcard in a set: nftables 1.0.2 (Ubuntu 22.04) refuses it.
    '    iifname "dic-*" accept',
    '    iifname "lo" accept',
    `    udp dport ${SWARM_DATA_PORT} drop`,
    '  }',
    '}',
  ];
  const unit = [
    '[Unit]',
    'Description=Closes the Docker swarm data port outside Interconnect',
    'Before=docker.service',
    'After=nftables.service',
    '[Service]',
    'Type=oneshot',
    'RemainAfterExit=yes',
    `ExecStart=/usr/bin/env nft -f ${SWARM_GUARD_FILE}`,
    '[Install]',
    'WantedBy=multi-user.target',
  ];

  return [
    'if command -v nft >/dev/null 2>&1; then',
    `cat > ${SWARM_GUARD_FILE} <<'DECABILL_EOF'`,
    ...table,
    'DECABILL_EOF',
    `nft -f ${SWARM_GUARD_FILE}`,
    'if command -v systemctl >/dev/null 2>&1; then',
    `cat > /etc/systemd/system/${SWARM_GUARD_UNIT} <<'DECABILL_EOF'`,
    ...unit,
    'DECABILL_EOF',
    `systemctl daemon-reload >/dev/null 2>&1 && systemctl enable ${SWARM_GUARD_UNIT} >/dev/null 2>&1 || true`,
    'fi',
    'fi',
  ];
}

export function prepareLines(swarmId: string, mtu: number): string[] {
  if (!SWARM_ID_PATTERN.test(swarmId)) throw new Error('Invalid swarm id');

  const size = integer(mtu, 1000, 9000);

  return [
    'set -e',
    `[ "$(docker info --format '{{.Swarm.LocalNodeState}}')" = inactive ] || { echo 'already in a swarm' >&2; exit ${SWARM_EXISTS_EXIT_CODE}; }`,
    `mkdir -p ${SWARM_HOST_DIR}`,
    `chmod 700 ${SWARM_HOST_DIR}`,
    ...guardLines(),
    // Docker creates this bridge itself (with 1500 bytes) when it is missing; one in use is left alone.
    `B=$(docker network inspect docker_gwbridge --format '{{index .Options "${SWARM_MTU_OPTION}"}} {{len .Containers}}' 2>/dev/null || true)`,
    `case "$B" in ''|*' 0') if [ "\${B% *}" != ${size} ]; then`,
    '[ -z "$B" ] || docker network rm docker_gwbridge >/dev/null',
    `docker network create --driver bridge --opt com.docker.network.bridge.name=docker_gwbridge --opt com.docker.network.bridge.enable_icc=false --opt com.docker.network.bridge.enable_ip_masquerade=true --opt ${SWARM_MTU_OPTION}=${size} docker_gwbridge >/dev/null`,
    'fi;; esac',
    `printf '%s\\n' ${swarmId} > ${SWARM_MARKER_FILE}`,
  ];
}

/**
 * `_dcb_gave_up <service ids>` prints the names of services with local data that Swarm no longer starts, because they
 * failed as often as `max_attempts` allows.
 */
export function gaveUpLines(): string[] {
  return [
    '_dcb_gave_up() { for _dcb_s in "$@"; do',
    `_dcb_l=$(docker service inspect "$_dcb_s" --format '{{with .Spec.TaskTemplate.RestartPolicy}}{{with .MaxAttempts}}{{.}}{{end}}{{end}} {{with .Spec.Mode.Replicated}}{{.Replicas}}{{end}} {{json .Spec.TaskTemplate.ContainerSpec.Mounts}}' 2>/dev/null) || continue`,
    `case "$_dcb_l" in ' '*|'0 '*|*' 0 '*) continue;; *${SWARM_VOLUMES_DIR}/*) ;; *) continue;; esac`,
    `_dcb_t=$(docker service ps "$_dcb_s" --format '{{.DesiredState}}' 2>/dev/null) || continue`,
    `[ -z "$_dcb_t" ] || printf '%s\\n' "$_dcb_t" | grep -qvE '^(Shutdown|Remove)$' || docker service inspect "$_dcb_s" --format '{{.Spec.Name}}' || true`,
    'done; }',
  ];
}

/**
 * `_dcb_forgotten` prints the ids of services Swarm forgot to start: a service that is updated while its containers wait
 * for a server is no longer looked at, also when the server is back. Nothing of them runs or stops on a server that
 * answers. Once updated with `--force` they count as waiting again, not as forgotten.
 */
export function forgottenLines(): string[] {
  return [
    `_dcb_forgotten() { _dcb_n=$(docker node ls --format '{{.ID}} {{.Status}}' | sed -n 's/ Ready$//p' | tr '\\n' ' ')`,
    '_dcb_l=$(docker service ls -q --filter mode=replicated) || return 0',
    '[ -n "$_dcb_l" ] || return 0',
    // Not by the number of replicas: it includes containers Docker replaced on a server that is off. Unresolved, the
    // name is the id of the service and the number of the container.
    `docker service ps $_dcb_l --no-trunc --no-resolve --format '{{.Name}}|{{.ID}}|{{.Node}}|{{.DesiredState}}|{{.CurrentState}}' 2>/dev/null | awk -F'|' -v ready="$_dcb_n" 'BEGIN { n = split(ready, r, / +/); for (i = 1; i <= n; i++) up[r[i]] = 1 } { s = $1; sub(/[.].*/, "", s) } $4 !~ /^(Shutdown|Remove)$/ { if ($5 ~ /^Pending/) ids[s] = ids[s] " " $2; else busy[s] = 1 } $5 ~ /^(${LIVE_TASK_STATES})/ && ($3 in up) { busy[s] = 1 } END { for (s in ids) if (!(s in busy)) print s ids[s] }' | while read -r _dcb_s _dcb_t; do`,
    `_dcb_u=$(docker service inspect "$_dcb_s" --format '{{.UpdatedAt}}' 2>/dev/null) || continue`,
    `_dcb_c=$(docker inspect --type task --format '{{.CreatedAt}}' $_dcb_t 2>/dev/null | LC_ALL=C sort | tail -n 1) || continue`,
    `[ -n "$_dcb_c" ] && [ "$_dcb_c" != "$_dcb_u" ] && [ "$(printf '%s\\n%s\\n' "$_dcb_c" "$_dcb_u" | LC_ALL=C sort | head -n 1)" = "$_dcb_c" ] || continue`,
    'echo "$_dcb_s"',
    'done; }',
  ];
}
