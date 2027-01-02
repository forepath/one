import {
  SWARM_VOLUME_GUARD_FILE,
  SWARM_VOLUME_GUARD_UNIT,
  SWARM_VOLUMES_DIR,
} from '../../constants/container-swarm-volumes.constants';
import { SWARM_VOLUME_GUARD_SCRIPT } from '../../constants/swarm-volume-guard.constants';

const UNIT = [
  '[Unit]',
  'Description=Keeps Docker swarm services off missing or empty volumes',
  // Checked before the first task can start; without this program the volumes stay locked.
  'Before=docker.service',
  'After=local-fs.target remote-fs.target',
  'StartLimitIntervalSec=0',
  '[Service]',
  `ExecStartPre=/bin/sh ${SWARM_VOLUME_GUARD_FILE} check`,
  `ExecStart=/bin/sh ${SWARM_VOLUME_GUARD_FILE} run`,
  `ExecStopPost=/bin/sh ${SWARM_VOLUME_GUARD_FILE} disarm`,
  'Restart=always',
  'RestartSec=2',
  '[Install]',
  'WantedBy=multi-user.target',
].join('\n');

/** Installs the program or replaces an older one; does nothing when it runs as it should. */
export function swarmVolumeGuardLines(): string[] {
  const directory = SWARM_VOLUME_GUARD_FILE.replace(/\/[^/]+$/, '');
  const unit = `/etc/systemd/system/${SWARM_VOLUME_GUARD_UNIT}`;

  return [
    `mkdir -p ${directory} ${SWARM_VOLUMES_DIR}`,
    `chmod 700 ${SWARM_VOLUMES_DIR}`,
    `cat > ${SWARM_VOLUME_GUARD_FILE}.new <<'DECABILL_EOF'`,
    `${SWARM_VOLUME_GUARD_SCRIPT.trimEnd()}`,
    'DECABILL_EOF',
    `cat > ${unit}.new <<'DECABILL_EOF'`,
    UNIT,
    'DECABILL_EOF',
    `if cmp -s ${SWARM_VOLUME_GUARD_FILE}.new ${SWARM_VOLUME_GUARD_FILE} && cmp -s ${unit}.new ${unit} && systemctl is-active -q ${SWARM_VOLUME_GUARD_UNIT}; then`,
    `rm -f ${SWARM_VOLUME_GUARD_FILE}.new ${unit}.new`,
    'else',
    `mv -f ${SWARM_VOLUME_GUARD_FILE}.new ${SWARM_VOLUME_GUARD_FILE}`,
    `mv -f ${unit}.new ${unit}`,
    'systemctl daemon-reload',
    `systemctl enable ${SWARM_VOLUME_GUARD_UNIT} >/dev/null 2>&1`,
    `systemctl restart ${SWARM_VOLUME_GUARD_UNIT}`,
    'fi',
  ];
}
