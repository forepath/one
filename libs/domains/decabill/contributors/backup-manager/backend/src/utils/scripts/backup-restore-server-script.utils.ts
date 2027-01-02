import { gzipSync } from 'node:zlib';

import { BACKUP_FINISH_UNIT, BACKUP_STATE_DIR } from '../../constants/backup-host.constants';
import {
  BACKUP_SERVER_EXCLUDES,
  RESTORE_PROTECTED_ETC,
  RESTORE_PROTECTED_ROOT,
  RESTORE_PROTECTED_USR,
} from '../../constants/backup-protected-folders.constants';
import type { RestoreScriptInput } from '../../types/backup-scripts.types';
import { backupExitCode } from '../backup-exit-codes.utils';

import { quoteExact, quoteLines } from './backup-quote.utils';
import { volumeRows } from './backup-restore-docker-script.utils';
import { buildRestoreFinishScript } from './backup-restore-finish-script.utils';
import { buildRestoreLockedVolumeScript } from './backup-volume.utils';

export function buildServerRestoreBody(input: RestoreScriptInput): string {
  const os = input.os ?? { id: '', version: '', arch: '' };
  const finish = gzipSync(`set -o pipefail\n${buildRestoreFinishScript(input)}\n`, { level: 9 }).toString('base64');
  const etcExcludes = RESTORE_PROTECTED_ETC.map((entry) => `/${entry}`);
  const usrExcludes = RESTORE_PROTECTED_USR.map((entry) => `/${entry}`);

  return `. /etc/os-release
if [ "\${ID:-}" != ${quoteExact(os.id)} ] || [ "\${VERSION_ID:-}" != ${quoteExact(os.version)} ] || [ "$(uname -m)" != ${quoteExact(os.arch)} ]; then
  die ${backupExitCode('os_mismatch')} "this server runs \${ID:-} \${VERSION_ID:-} ($(uname -m)), the backup is from ${[os.id, os.version, os.arch].map((value) => value.replace(/[^A-Za-z0-9._-]/g, '')).join(' ')}"
fi
data_root() { grep -o '"data-root"[[:space:]]*:[[:space:]]*"[^"]*"' "$1/etc/docker/daemon.json" 2> /dev/null | head -n 1 | cut -d'"' -f4; }
in_swarm() {
  local d
  if has_docker; then
    case "$(docker info -f '{{.Swarm.LocalNodeState}}' 2> /dev/null)" in ''|inactive) return 1 ;; *) return 0 ;; esac
  fi
  d="$(data_root "")"; [ -e "\${d:-/var/lib/docker}/swarm/docker-state.json" ]
}
refuse_swarm_member() { if in_swarm; then die ${backupExitCode('swarm_member')} "this server is a member of a Docker swarm: remove it from the swarm first"; fi; }
refuse_swarm_member
command -v rsync > /dev/null || die ${backupExitCode('tools_missing')} "rsync is not installed"
STAGE="$STATE/stage"; rm -rf "$STAGE"; mkdir -p "$STAGE"
NEED="$(r stats --mode restore-size --json "$SNAP" 2> /dev/null | sed -n 's/.*"total_size":\\([0-9]*\\).*/\\1/p')"
SIZE="$(df -B1 --output=size / | tail -n 1 | tr -dc 0-9)"
FREE="$(df -B1 --output=avail / | tail -n 1 | tr -dc 0-9)"
if [ "\${NEED:-0}" -gt $((SIZE * 95 / 100)) ] || [ "$FREE" -lt 2147483648 ]; then die ${backupExitCode('no_space')} "the server has too little disk space for this backup"; fi
fetch_exports "$EXPORTS"
SYSTEM=""
for d in usr etc bin sbin lib lib32 lib64 libx32; do
  if [ -L "/$d" ] || [ ! -d "/$d" ]; then continue; fi
  log "Reading /$d"
  mkdir -p "$STAGE/$d"
  rr "$SNAP:/$d" --target "$STAGE/$d" -q > /dev/null && dir_attributes "/$d" "$STAGE/$d" || { rm -rf "$STAGE"; failed; }
  SYSTEM="$SYSTEM $d"
done
[ -s "$STAGE/etc/passwd" ] || { rm -rf "$STAGE"; die ${backupExitCode('restore_failed')} "the backup holds no system"; }

# Reading the system takes a while.
if in_swarm; then rm -rf "$STAGE"; refuse_swarm_member; fi
log "Stopping the services"
printf '%s\\n' ${quoteLines([...RESTORE_PROTECTED_ROOT, ...BACKUP_SERVER_EXCLUDES])} > "$SEC/keep"
findmnt -rn -o TARGET,FSTYPE | awk '$2 !~ /^(ext[234]|xfs|btrfs|f2fs|zfs|jfs|reiserfs)$/ && $1 != "/" { print $1 }' | while read -r m; do printf '%b\\n' "$m"; done >> "$SEC/keep"
if has_docker; then
  ROOT="$(docker info -f '{{.DockerRootDir}}' 2> /dev/null)"; ROOT="\${ROOT:-/var/lib/docker}"
  docker ps -q | xargs -r docker stop -t 60 > /dev/null 2>&1
else
  ROOT=/var/lib/docker
fi
printf '%s/*\\n!%s/volumes\\n' "$ROOT" "$ROOT" >> "$SEC/keep"
# The backed-up server may keep Docker's data elsewhere: its node identity in a swarm must not come back.
D="$(data_root "$STAGE")"; printf '%s/swarm\\n' "\${D:-/var/lib/docker}" >> "$SEC/keep"
systemctl stop docker.socket docker containerd postgresql mariadb mysql mysqld mongod nginx apache2 httpd php-fpm redis redis-server cron crond unattended-upgrades > /dev/null 2>&1

STARTED=1
log "Restoring the data"
rr "$SNAP" --target / --delete --exclude-file "$SEC/keep" -q > /dev/null
CODE=$?
if [ $CODE != 0 ]; then tail -n 10 "$SEC/err" | cut -c1-300; warn files_not_restored "$(grep -c . "$SEC/err")"; fi
# Everything of Decabill stays as it is on this server, so the locked volumes come back one by one.
printf '%s\\n' ${volumeRows(input.volumes)} | grep -v '^$' > "$SEC/volumes"
${buildRestoreLockedVolumeScript()}
while IFS='|' read -r v mp id; do
  log "Restoring the volume $v"
  lock_volume "$id" "$mp" && fill_volume "$mp" "$id" || warn volume_not_restored "$v"
done < "$SEC/volumes"
# Attached disks usually lie there: they stay as they are, their files can be restored on their own.
for d in /mnt /media; do
  if [ -n "$(r ls --json "$SNAP" "$d" 2> /dev/null | grep -m 1 '"type":"file"')" ]; then warn mounts_not_restored "$d"; fi
done
printf '%s\\n' ${quoteLines(etcExcludes)} > "$SEC/keep_etc"
printf '%s\\n' ${quoteLines(usrExcludes)} > "$SEC/keep_usr"
printf '/modules\\n/firmware\\n' > "$SEC/keep_lib"
: > "$SEC/keep_other"
mkdir -p "$STATE"
printf '%s' ${quoteExact(finish)} | base64 -d | gzip -dc > "$STATE/finish.sh" || failed
for d in $SYSTEM; do
  log "Restoring /$d"
  case $d in etc|usr|lib) k="$SEC/keep_$d" ;; *) k="$SEC/keep_other" ;; esac
  # rsync writes every file next to the old one and renames it: running programs keep the version they started with.
  rsync -aHAX --delete --numeric-ids --exclude-from="$k" "$STAGE/$d/" "/$d/" 2> "$SEC/err" || { tail -n 5 "$SEC/err" | cut -c1-300; warn files_not_restored "/$d"; }
done
rm -rf "$STAGE"
cat > /etc/systemd/system/${BACKUP_FINISH_UNIT} <<UNIT
[Unit]
Description=Decabill: finish the restore of this server
After=network-online.target docker.service
Wants=network-online.target
[Service]
Type=oneshot
TimeoutStartSec=4200
KillMode=mixed
ExecStart=/bin/bash ${BACKUP_STATE_DIR}/finish.sh
[Install]
WantedBy=multi-user.target
UNIT
command -v restorecon > /dev/null && restorecon -RF /etc/systemd/system ${BACKUP_STATE_DIR} > /dev/null 2>&1
systemctl daemon-reload
systemctl enable ${BACKUP_FINISH_UNIT} > /dev/null 2>&1 || warn finish_not_scheduled ""
emit restart 1
log "Restarting the server"
systemd-run --quiet --collect --on-active=10 systemctl reboot
exit 0`;
}
