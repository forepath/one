import { createHash } from 'node:crypto';

import { SWARM_VOLUME_GUARD_FILE, SWARM_VOLUME_GUARD_UNIT } from './container-swarm-volumes.constants';
import { SWARM_VOLUME_GUARD_SCRIPT } from './swarm-volume-guard.constants';

export const VOLUME_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const RELABEL =
  'if command -v selinuxenabled >/dev/null 2>&1 && selinuxenabled; then chcon -R -t container_file_t';

const GUARD_HASH = createHash('sha256').update(SWARM_VOLUME_GUARD_SCRIPT).digest('hex');

/** All volumes of a server as the program there sees them. */
export const SWARM_VOLUME_STATUS_SCRIPT = [
  `echo '@@guard'`,
  `[ "$(sha256sum ${SWARM_VOLUME_GUARD_FILE} 2>/dev/null | cut -d' ' -f1)" = ${GUARD_HASH} ] && systemctl is-active -q ${SWARM_VOLUME_GUARD_UNIT} && echo ok`,
  `echo '@@volumes'`,
  `[ ! -f ${SWARM_VOLUME_GUARD_FILE} ] || sh ${SWARM_VOLUME_GUARD_FILE} status`,
  'exit 0',
].join('\n');

/** Most searches of one script: the length of a command is limited. */
export const MAX_SWARM_VOLUME_SEARCHES = 50;
