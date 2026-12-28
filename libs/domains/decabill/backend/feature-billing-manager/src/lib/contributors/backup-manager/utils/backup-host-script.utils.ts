import { buildHostPackageLockScript, buildHostPackageManagerScript } from '../../../utils/scripts/host-bootstrap.utils';
import {
  buildDetachedRunStartScript,
  buildDetachedRunStatusScript,
  buildDetachedRunStopScript,
  DETACHED_RUN_ID_PATTERN,
} from '../../../utils/scripts/host-detached-run.utils';
import {
  BACKUP_RCLONE_VERSION,
  BACKUP_RESTIC_VERSION,
  BACKUP_RUN_MODULE,
  BACKUP_SECRETS_DIR,
  BACKUP_STATE_DIR,
  BACKUP_TOOL_DOWNLOADS,
  BACKUP_TOOLS_DIR,
  backupExitCode,
} from '../constants/backup-manager.constants';

import { BACKUP_HOST_PATHS } from './backup-restore-script.utils';
import { BACKUP_LOCK_PATH, buildBackupPrelude, buildBackupToolsScript, quoteExact } from './backup-shell.utils';

export const BACKUP_READY_MARKER = 'DECABILL_BACKUP_READY';
export const BACKUP_REMOVED_MARKER = 'DECABILL_BACKUP_REMOVED';
export const BACKUP_TARGET_OK_MARKER = 'DECABILL_BACKUP_TARGET_OK';
const RESULT_LIMIT_BYTES = 512 * 1024;
const LOG_TAIL_BYTES = 32 * 1024;

/** Installs restic and rclone (pinned versions, checksums compared) and the few packages the scripts need. */
export function buildBackupInstallScript(): string {
  const arch = (name: 'amd64' | 'arm64') => {
    const { restic, rclone } = BACKUP_TOOL_DOWNLOADS[name];

    return `RESTIC_URL=${restic.url}; RESTIC_SUM=${restic.sha256}; RCLONE_URL=${rclone.url}; RCLONE_SUM=${rclone.sha256}`;
  };

  return `set -e
log() { printf '%s\\n' "$*"; }
B=${BACKUP_TOOLS_DIR}/bin
case "$(uname -m)" in
  x86_64) ${arch('amd64')} ;;
  aarch64|arm64) ${arch('arm64')} ;;
  *) log "ERROR: unsupported processor $(uname -m)"; exit 1 ;;
esac
missing() { for t in curl bzip2 unzip rsync ssh-keyscan flock findmnt pgrep; do command -v $t > /dev/null 2>&1 || return 0; done; return 1; }
if missing; then
${buildHostPackageManagerScript()}
${buildHostPackageLockScript()}
pkg_update || true
if [ $HOST_PKG = apt ]; then pkg_install curl ca-certificates bzip2 unzip rsync openssh-client util-linux procps; else pkg_install curl ca-certificates bzip2 unzip rsync openssh-clients util-linux procps-ng; fi
fi
mkdir -p $B ${BACKUP_STATE_DIR}/runs ${BACKUP_STATE_DIR}/tmp
chmod 700 ${BACKUP_STATE_DIR}
if [ "$($B/restic version 2> /dev/null | awk '{ print $2 }')" != ${BACKUP_RESTIC_VERSION} ] || [ "$($B/rclone version 2> /dev/null | awk 'NR == 1 { print $2 }')" != v${BACKUP_RCLONE_VERSION} ]; then
  T="$(mktemp -d ${BACKUP_STATE_DIR}/install.XXXXXX)"
  trap 'rm -rf "$T"' EXIT
  get() { curl -fsSL --proto '=https' --retry 5 --retry-delay 3 --retry-all-errors --max-time 600 -o "$T/$1" "$2"; printf '%s  %s\\n' "$3" "$T/$1" | sha256sum -c --quiet -; }
  get restic.bz2 "$RESTIC_URL" "$RESTIC_SUM"
  get rclone.zip "$RCLONE_URL" "$RCLONE_SUM"
  bunzip2 "$T/restic.bz2"
  unzip -q -j "$T/rclone.zip" '*/rclone' -d "$T"
  install -m 755 "$T/restic" $B/restic.new; mv -f $B/restic.new $B/restic
  install -m 755 "$T/rclone" $B/rclone.new; mv -f $B/rclone.new $B/rclone
  if command -v restorecon > /dev/null; then restorecon -R ${BACKUP_TOOLS_DIR} || true; fi
fi
$B/restic version > /dev/null
$B/rclone version > /dev/null
echo ${BACKUP_READY_MARKER}`;
}

/** Removes the tools and working files; backups on the targets stay. */
export function buildBackupUninstallScript(): string {
  return `exec 8>${BACKUP_LOCK_PATH}
flock -w 600 8 || exit ${backupExitCode('server_busy')}
rm -rf ${BACKUP_HOST_PATHS.join(' ')} ${BACKUP_SECRETS_DIR}
rm -f ${BACKUP_LOCK_PATH}
echo ${BACKUP_REMOVED_MARKER}`;
}

/** Starts a detached run; the credentials (stdin) go to the run's tmpfs folder, never into the script. */
export function buildBackupStartScript(runId: string, script: string): string {
  assertRunId(runId);

  const dir = `${BACKUP_SECRETS_DIR}/${runId}`;

  return `umask 077
mkdir -p ${dir} && chmod 700 ${BACKUP_SECRETS_DIR} ${dir} && cat > ${dir}/env || exit 1
rm -f ${BACKUP_STATE_DIR}/runs/${runId}.result ${BACKUP_STATE_DIR}/runs/${runId}.finished
(
${buildDetachedRunStartScript({ module: BACKUP_RUN_MODULE, runId, script })}
) || { rm -rf ${dir}; exit 1; }`;
}

/** Status, log tail, progress and result lines of one run. */
export function buildBackupStatusScript(runId: string): string {
  assertRunId(runId);

  const base = `${BACKUP_STATE_DIR}/runs/${runId}`;

  return `${buildDetachedRunStatusScript({ module: BACKUP_RUN_MODULE, runIds: [runId], logTailBytes: LOG_TAIL_BYTES })}
if [ -f ${base}.finished ]; then echo "@@finished $(tr -dc 0-9 < ${base}.finished)"; fi
if [ -f ${base}.progress ]; then echo "@@progress $(tail -c 4000 ${base}.progress | grep -a '"message_type":"status"' | tail -n 1 | base64 -w0)"; fi
if [ -f ${base}.result ]; then head -c ${RESULT_LIMIT_BYTES} ${base}.result; fi
exit 0`;
}

/** Stops a run; containers it had stopped start again (its own exit handler does that, this is the safety net). */
export function buildBackupStopScript(runId: string): string {
  assertRunId(runId);

  return `${buildDetachedRunStopScript({ module: BACKUP_RUN_MODULE, runId })}
${buildBackupRecoverScript(runId)}`;
}

/** After a lost run (restart, crash): removes its credentials and starts containers it had stopped. */
export function buildBackupRecoverScript(runId: string): string {
  assertRunId(runId);

  const stopped = `${BACKUP_STATE_DIR}/runs/${runId}.stopped`;

  return `if [ -s ${stopped} ]; then while read -r c; do docker start "$c" > /dev/null 2>&1; done < ${stopped}; rm -f ${stopped}; fi
rm -rf ${BACKUP_SECRETS_DIR}/${runId}
exit 0`;
}

function interactiveHead(runId: string): string {
  assertRunId(runId);

  return `RUN=${runId}
${buildBackupPrelude()}
trap 'rm -rf "$SEC" "$OUT"' EXIT
cat > "$SEC/env"
${buildBackupToolsScript()}`;
}

/** Connection test: writes, reads and deletes a small file. Credentials come over stdin. */
export function buildBackupTargetTestScript(runId: string, location: string): string {
  return `${interactiveHead(runId)}
export RCLONE_LOW_LEVEL_RETRIES=2 RCLONE_RETRIES=1 RCLONE_TIMEOUT=30s
F=${quoteExact(`${location}/connection-test-${runId}`)}
[ ! -f "$OUT" ] || cat "$OUT"
printf 'decabill' | rc rcat "$F" 2> "$SEC/err" || target_error "$SEC/err" ${backupExitCode('target_not_writable')} "the target cannot be written to"
[ "$(rc cat "$F" 2> "$SEC/err")" = decabill ] || target_error "$SEC/err" ${backupExitCode('target_not_writable')} "the test file could not be read back"
rc deletefile "$F" 2> "$SEC/err" || target_error "$SEC/err" ${backupExitCode('target_not_writable')} "the test file could not be deleted"
echo ${BACKUP_TARGET_OK_MARKER}`;
}

/** stdin of {@link buildBackupBrowseScript}: the credentials and the folder. User input never enters the command line. */
export function buildBackupBrowseInput(targetEnv: string, path: string): string {
  return `${targetEnv}BROWSE_PATH=${quoteExact(path)}\n`;
}

/** Entries of one folder of a snapshot (one JSON object per line, bounded). Reads {@link buildBackupBrowseInput}. */
export function buildBackupBrowseScript(runId: string, snapshotId: string, limit: number): string {
  return `${interactiveHead(runId)}
r ls --json ${snapshotId} "$BROWSE_PATH" 2> "$SEC/err" | head -n ${limit + 2}
C=\${PIPESTATUS[0]}
[ "$C" = 0 ] || [ "$C" = 141 ] || [ "$C" = 2 ] || target_error "$SEC/err" ${backupExitCode('target_unreachable')} "the backup cannot be read"
exit 0`;
}

function assertRunId(runId: string): void {
  if (!DETACHED_RUN_ID_PATTERN.test(runId)) throw new Error('Invalid run id');
}
