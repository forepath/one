import { shellSingleQuote } from '../../../utils/scripts/env.utils';
import { buildHostPackageLockScript, buildHostPackageManagerScript } from '../../../utils/scripts/host-bootstrap.utils';
import {
  ANTIVIRUS_DAEMON_MIN_MEMORY_KB,
  ANTIVIRUS_HOST_CONFIG_DIR,
  ANTIVIRUS_HOST_LIB_DIR,
  ANTIVIRUS_HOST_QUARANTINE_DIR,
  ANTIVIRUS_HOST_RUNS_DIR,
  ANTIVIRUS_HOST_SCAN_LIMIT,
  ANTIVIRUS_HOST_STATE_DIR,
  ANTIVIRUS_MAX_FINDINGS,
  ANTIVIRUS_SCAN_RUNNER,
  ANTIVIRUS_SCHEDULED_UNIT,
  type AntivirusScannerMode,
  type AntivirusScannerModeSetting,
  type AntivirusScheduleFrequency,
  ANTIVIRUS_UUID_PATTERN,
} from '../constants/antivirus.constants';

/**
 * Shell scripts of the Antivirus add-on (pure; exported for tests). They run as root through the node agent or SSH on
 * the base images of the built-in provisioning: Ubuntu and Debian (apt: `clamav-daemon`, `clamav-freshclam`) and
 * Rocky, Alma and CentOS Stream (dnf: EPEL `clamd@scan`, `clamav-freshclam`). Decabill-owned files live in
 * /etc/decabill/antivirus (unit names, scanner mode, schedule), /usr/local/lib/decabill/antivirus (scan runner) and
 * /var/lib/decabill/antivirus (scan runs, quarantine). User-supplied values (paths, signatures) only reach the scripts
 * validated and quoted, or base64-encoded.
 */

/** Printed by the install script on success. */
export const ANTIVIRUS_READY_MARKER = 'ANTIVIRUS_READY';
export const ANTIVIRUS_UNINSTALLED_MARKER = 'ANTIVIRUS_UNINSTALLED';

const LOG_FUNCTION = `log() { echo "[$(date +'%Y-%m-%d %H:%M:%S')] $*"; }`;
const ENV_FILE = `${ANTIVIRUS_HOST_CONFIG_DIR}/env`;
const LOAD_ENV = `[ -f ${ENV_FILE} ] && . ${ENV_FILE}`;

/** Packages the install added (only these are removed again; ClamAV the customer had before stays). */
export const ANTIVIRUS_INSTALLED_PACKAGES_FILE = `${ANTIVIRUS_HOST_CONFIG_DIR}/installed-packages`;

/**
 * Exit codes of the file actions: 3 the file is gone, 4 the restore target exists, 5 the original folder is gone,
 * 6 unsafe path (symlink in the path, not a regular file, control characters, foreign-owned folder), 7 the file changed
 * since the scan (device:inode), 8 the scanner no longer reports it, 9 protected system location.
 */
export const ANTIVIRUS_FILE_EXIT = {
  missing: 3,
  exists: 4,
  noParent: 5,
  unsafe: 6,
  changed: 7,
  notInfected: 8,
  protected: 9,
} as const;

/** System locations files are never deleted from or restored into (the quarantine can still take them). */
export const ANTIVIRUS_PROTECTED_PREFIXES = [
  '/etc',
  '/usr',
  '/bin',
  '/sbin',
  '/lib',
  '/lib32',
  '/lib64',
  '/libx32',
  '/boot',
  '/proc',
  '/sys',
  '/dev',
  '/run',
  '/var/lib/decabill',
] as const;

const PROTECTED_CASE = ANTIVIRUS_PROTECTED_PREFIXES.map((prefix) => `${prefix} | ${prefix}/*`).join(' | ');
/**
 * Path checks of the file actions (bash functions):
 * - `av_canonical P`: P is absolute, free of control characters and its `realpath -e` is P itself (no symlink in any
 *   component, no `.` / `..` segments).
 * - `av_protected P`: P lies in a system location.
 * - `av_identity P`: `device:inode` of P.
 * - `av_infected P`: the scanner (clamd when it runs, otherwise clamscan) still reports P; guards against file names
 *   that forge a finding line (a name with a line break can make the log show any path).
 */
const PATH_CHECK_FUNCTIONS = `av_canonical() {
    case "$1" in /*) ;; *) return 1 ;; esac
    [ "$1" = "$(printf '%s' "$1" | tr -d '\\000-\\037\\177')" ] || return 1
    [ "$(realpath -e -- "$1" 2> /dev/null)" = "$1" ]
}
av_protected() {
    case "$1" in ${PROTECTED_CASE}) return 0 ;; esac
    return 1
}
av_identity() { stat -c '%d:%i' -- "$1"; }
av_infected() {
    # Output first, then the match: the scanner exits 1 when it finds something, which a pipeline under pipefail
    # would report as failure.
    local OUT
    if [ -n "\${CLAMD_UNIT:-}" ] && systemctl is-active --quiet "$CLAMD_UNIT" && command -v clamdscan > /dev/null 2>&1; then
        OUT="$(clamdscan --config-file="\${CLAMD_CONF:-/etc/clamav/clamd.conf}" --fdpass --no-summary "$1" 2> /dev/null)"
    else
        OUT="$(clamscan --no-summary "$1" 2> /dev/null)"
    fi
    printf '%s\n' "$OUT" | grep ' FOUND$' > /dev/null
}`;

/** Exit code of a manual scan that found another scan running. */
export const ANTIVIRUS_BUSY_EXIT = 75;

/** Scan runner installed on the host (manual scans through detached runs, scheduled scans through the timer). */
export const ANTIVIRUS_SCAN_RUNNER_SCRIPT = `#!/bin/bash
# Decabill antivirus scan runner (managed by Decabill, replaced on install).
# Usage: scan.sh scheduled | scan.sh run <run-id> <kind> <path>...
set -u
DIR=${ANTIVIRUS_HOST_RUNS_DIR}
[ -f ${ENV_FILE} ] && . ${ENV_FILE}
umask 077
mkdir -p "$DIR"
SELF_EXIT=0
if [ "\${1:-}" = scheduled ]; then
    ID="$(cat /proc/sys/kernel/random/uuid)"
    KIND=scheduled
    PATHS=()
    if [ -f ${ANTIVIRUS_HOST_CONFIG_DIR}/scheduled-paths ]; then
        while IFS= read -r P; do [ -n "$P" ] && PATHS+=("$P"); done < ${ANTIVIRUS_HOST_CONFIG_DIR}/scheduled-paths
    fi
    [ \${#PATHS[@]} -eq 0 ] && PATHS=(/)
    exec > "$DIR/$ID.log" 2>&1
    SELF_EXIT=1
elif [ "\${1:-}" = run ] && [ $# -ge 4 ]; then
    ID="$2"
    KIND="$3"
    shift 3
    PATHS=("$@")
else
    echo "usage: scan.sh scheduled | scan.sh run <run-id> <kind> <path>..." >&2
    exit 2
fi
case "$ID" in '' | *[!a-f0-9-]*) echo "invalid run id" >&2; exit 2 ;; esac
case "$KIND" in manual | scheduled) ;; *) echo "invalid kind" >&2; exit 2 ;; esac
# One scan per server: another running scan unit (manual or scheduled) wins.
OWN_UNIT="decabill-antivirus-$ID.service"
[ "$KIND" = scheduled ] && OWN_UNIT="${ANTIVIRUS_SCHEDULED_UNIT}.service"
OTHER="$(systemctl list-units --state=active --plain --no-legend 'decabill-antivirus-*' 2> /dev/null | awk '{print $1}' | grep -v -x -F "$OWN_UNIT" | sed -n 1p)"
if [ -n "$OTHER" ]; then
    if [ "$KIND" = scheduled ]; then
        rm -f "$DIR/$ID.log"
        exit 0
    fi
    printf 'kind=%s\nstarted=%s\n' "$KIND" "$(date +%s)" > "$DIR/$ID.meta"
    echo "Another scan is running ($OTHER)"
    exit ${ANTIVIRUS_BUSY_EXIT}
fi
{
    echo "kind=$KIND"
    echo "started=$(date +%s)"
    for P in "\${PATHS[@]}"; do echo "path=$(printf '%s' "$P" | base64 -w0)"; done
} > "$DIR/$ID.meta"
SCANNER=clamscan
if [ "$(cat ${ANTIVIRUS_HOST_CONFIG_DIR}/scanner-mode 2> /dev/null)" = daemon ] && command -v clamdscan > /dev/null 2>&1 \\
    && systemctl is-active --quiet "\${CLAMD_UNIT:-clamav-daemon}"; then
    SCANNER=clamdscan
fi
TARGETS=()
for P in "\${PATHS[@]}"; do
    if [ "$P" = / ]; then
        for D in /*; do
            case "$D" in /proc | /sys | /dev | /run) continue ;; esac
            [ -e "$D" ] && TARGETS+=("$D")
        done
    elif [ -e "$P" ]; then
        TARGETS+=("$P")
    else
        echo "WARNING: $P does not exist"
    fi
done
echo "@@scanner $SCANNER"
if [ \${#TARGETS[@]} -eq 0 ]; then
    echo "Infected files: 0"
    CODE=0
elif [ $SCANNER = clamdscan ]; then
    nice -n 10 clamdscan --config-file="\${CLAMD_CONF:-/etc/clamav/clamd.conf}" --multiscan --fdpass --infected "\${TARGETS[@]}"
    CODE=$?
else
    nice -n 10 clamscan --recursive --infected --exclude-dir='^/(proc|sys|dev|run)(/|$)' \\
        --exclude-dir='^${ANTIVIRUS_HOST_STATE_DIR}/' "\${TARGETS[@]}"
    CODE=$?
fi
echo "@@exit $CODE"
if [ $SELF_EXIT = 1 ]; then
    echo "$CODE" > "$DIR/$ID.exit.tmp"
    mv -f "$DIR/$ID.exit.tmp" "$DIR/$ID.exit"
fi
exit $CODE
`;

/**
 * Installs ClamAV (idempotent): packages, freshclam configuration (private mirror when set), the first signature
 * download, the resident scanner per `scannerMode` (`auto`: clamd from 3 GiB RAM), the scan runner and the scheduled
 * scan service. Waits for cloud-init and holds the host package lock. Prints {@link ANTIVIRUS_READY_MARKER}.
 */
export function buildAntivirusInstallScript(options: {
  scannerMode: AntivirusScannerModeSetting;
  mirrorUrl?: string | null;
}): string {
  const mirror = options.mirrorUrl?.trim() ?? '';

  return `set -e
if command -v cloud-init > /dev/null 2>&1; then cloud-init status --wait > /dev/null 2>&1 || true; fi
${LOG_FUNCTION}
{
${buildHostPackageLockScript()}
${buildHostPackageManagerScript()}
log "Installing ClamAV..."
pkg_names() {
    if [ $HOST_PKG = apt ]; then
        dpkg-query -W -f='\${Package} \${Status}\n' 2> /dev/null | awk '$NF == "installed" {print $1}' | sort -u
    else
        rpm -qa --qf '%{NAME}\n' | sort -u
    fi
}
PKGS_BEFORE="$(pkg_names)"
if [ $HOST_PKG = apt ]; then
    pkg_update
    pkg_install clamav clamav-daemon clamav-freshclam
    CLAMD_UNIT=clamav-daemon
    FRESHCLAM_UNIT=clamav-freshclam
    FRESHCLAM_CONF=/etc/clamav/freshclam.conf
    CLAMD_CONF=/etc/clamav/clamd.conf
else
    if ! rpm -q epel-release > /dev/null 2>&1; then
        if [ "$HOST_OS_ID" = centos ]; then
            dnf -y -q install epel-release epel-next-release || dnf -y -q install epel-release
        else
            pkg_install epel-release
        fi
    fi
    pkg_install clamav clamd clamav-update
    CLAMD_UNIT=clamd@scan
    FRESHCLAM_UNIT=clamav-freshclam
    FRESHCLAM_CONF=/etc/freshclam.conf
    CLAMD_CONF=/etc/clamd.d/scan.conf
    sed -i 's/^Example/#Example/' "$FRESHCLAM_CONF" "$CLAMD_CONF"
    sed -i '/^#*LocalSocket[[:space:]]/d' "$CLAMD_CONF"
    echo 'LocalSocket /run/clamd.scan/clamd.sock' >> "$CLAMD_CONF"
    command -v setsebool > /dev/null 2>&1 && setsebool -P antivirus_can_scan_system 1 || true
fi
mkdir -p ${ANTIVIRUS_HOST_CONFIG_DIR} ${ANTIVIRUS_HOST_LIB_DIR} ${ANTIVIRUS_HOST_RUNS_DIR} ${ANTIVIRUS_HOST_QUARANTINE_DIR}
# Only what this install added is removed later (EPEL stays; ClamAV the customer had before stays).
{
    [ -f ${ANTIVIRUS_INSTALLED_PACKAGES_FILE} ] && cat ${ANTIVIRUS_INSTALLED_PACKAGES_FILE}
    comm -13 <(printf '%s\n' "$PKGS_BEFORE") <(pkg_names) | grep -v -x -E 'epel-release|epel-next-release'
} | sort -u | sed '/^$/d' > ${ANTIVIRUS_INSTALLED_PACKAGES_FILE}.tmp || true
mv -f ${ANTIVIRUS_INSTALLED_PACKAGES_FILE}.tmp ${ANTIVIRUS_INSTALLED_PACKAGES_FILE}
chmod 700 ${ANTIVIRUS_HOST_STATE_DIR} ${ANTIVIRUS_HOST_RUNS_DIR} ${ANTIVIRUS_HOST_QUARANTINE_DIR}
cat > ${ENV_FILE} << ENV_EOF
CLAMD_UNIT=$CLAMD_UNIT
FRESHCLAM_UNIT=$FRESHCLAM_UNIT
FRESHCLAM_CONF=$FRESHCLAM_CONF
CLAMD_CONF=$CLAMD_CONF
ENV_EOF
MIRROR=${shellSingleQuote(mirror)}
sed -i '/^PrivateMirror /d' "$FRESHCLAM_CONF"
[ -n "$MIRROR" ] && echo "PrivateMirror $MIRROR" >> "$FRESHCLAM_CONF"
for EX in '^/proc/' '^/sys/' '^/dev/' '^/run/' '^${ANTIVIRUS_HOST_STATE_DIR}/'; do
    grep -qxF "ExcludePath $EX" "$CLAMD_CONF" || echo "ExcludePath $EX" >> "$CLAMD_CONF"
done
cat > ${ANTIVIRUS_SCAN_RUNNER} << 'RUNNER_EOF'
${ANTIVIRUS_SCAN_RUNNER_SCRIPT}RUNNER_EOF
chmod 700 ${ANTIVIRUS_SCAN_RUNNER}
cat > /etc/systemd/system/${ANTIVIRUS_SCHEDULED_UNIT}.service << 'UNIT_EOF'
[Unit]
Description=Decabill scheduled antivirus scan
After=network-online.target

[Service]
Type=oneshot
ExecStart=${ANTIVIRUS_SCAN_RUNNER} scheduled
Nice=10
IOSchedulingClass=idle
SuccessExitStatus=1
UNIT_EOF
systemctl daemon-reload
log "Downloading signatures..."
systemctl stop "$FRESHCLAM_UNIT" 2> /dev/null || true
for i in 1 2 3; do
    freshclam --quiet && break
    log "WARNING: signature download failed (attempt $i)"
    sleep 20
done
systemctl enable --now "$FRESHCLAM_UNIT" || log "WARNING: $FRESHCLAM_UNIT did not start"
MODE=${shellSingleQuote(options.scannerMode)}
if [ "$MODE" = auto ]; then
    MEM_KB="$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)"
    MODE=on-demand
    [ "\${MEM_KB:-0}" -ge ${ANTIVIRUS_DAEMON_MIN_MEMORY_KB} ] && MODE=daemon
fi
[ -f ${ANTIVIRUS_HOST_CONFIG_DIR}/scanner-mode ] || echo "$MODE" > ${ANTIVIRUS_HOST_CONFIG_DIR}/scanner-mode
if [ "$(cat ${ANTIVIRUS_HOST_CONFIG_DIR}/scanner-mode)" = daemon ]; then
    systemctl enable --now "$CLAMD_UNIT" || log "WARNING: $CLAMD_UNIT did not start"
else
    systemctl disable --now "$CLAMD_UNIT" 2> /dev/null || true
fi
} >> /var/log/decabill-antivirus-install.log 2>&1
command -v clamscan > /dev/null
echo ${ANTIVIRUS_READY_MARKER}`;
}

/**
 * Removes what the install added (the recorded packages, unless other packages depend on them) and every
 * Decabill-owned file (scan runner, units, schedule, scan runs). ClamAV packages the server had before stay. The
 * quarantine always stays (the files in it may be the only copy of data the customer wants back).
 * EPEL stays enabled.
 */
export function buildAntivirusUninstallScript(): string {
  return `set -e
${LOG_FUNCTION}
{
${buildHostPackageLockScript()}
${buildHostPackageManagerScript()}
log "Removing ClamAV..."
systemctl disable --now ${ANTIVIRUS_SCHEDULED_UNIT}.timer 2> /dev/null || true
systemctl stop ${ANTIVIRUS_SCHEDULED_UNIT}.service 2> /dev/null || true
for U in $(systemctl list-units --plain --no-legend 'decabill-antivirus-*' 2> /dev/null | awk '{print $1}'); do
    systemctl stop "$U" 2> /dev/null || true
done
rm -f /etc/systemd/system/${ANTIVIRUS_SCHEDULED_UNIT}.service /etc/systemd/system/${ANTIVIRUS_SCHEDULED_UNIT}.timer
systemctl daemon-reload
# Only packages the install added, never core packages (protected by dnf or vital for the server), and only when
# removing them takes nothing else along: first everything recorded, else the ClamAV packages alone.
pkg_installed() {
    if [ $HOST_PKG = apt ]; then
        dpkg-query -W -f='\${Status}' "$1" 2> /dev/null | grep ' installed$' > /dev/null
    else
        rpm -q "$1" > /dev/null 2>&1
    fi
}
pkg_removal_safe() {
    if [ $HOST_PKG = apt ]; then
        [ -z "$(apt-get -s remove "$@" 2> /dev/null | awk '/^Remv / {print $2}' | grep -v -x -F -f ${ANTIVIRUS_INSTALLED_PACKAGES_FILE} || true)" ]
    else
        rpm -e --test "$@" > /dev/null 2>&1
    fi
}
FULL=""
CLAM=""
if [ -f ${ANTIVIRUS_INSTALLED_PACKAGES_FILE} ]; then
    while IFS= read -r P; do
        case "$P" in '' | *[!A-Za-z0-9.+_-]*) continue ;; esac
        case "$P" in
            systemd* | dbus* | dnf* | rpm* | yum* | python3* | kernel* | openssh* | sudo | openssl* | ca-certificates | cron* | apt* | dpkg* | libc6 | glibc* | bash | coreutils) continue ;;
        esac
        [ $HOST_PKG = dnf ] && cat /etc/dnf/protected.d/*.conf 2> /dev/null | grep -x -F "$P" > /dev/null && continue
        pkg_installed "$P" || continue
        FULL="$FULL $P"
        case "$P" in *clam*) CLAM="$CLAM $P" ;; esac
    done < ${ANTIVIRUS_INSTALLED_PACKAGES_FILE}
fi
REMOVE=""
if [ -n "$FULL" ] && pkg_removal_safe $FULL; then
    REMOVE="$FULL"
elif [ -n "$CLAM" ] && pkg_removal_safe $CLAM; then
    REMOVE="$CLAM"
    log "WARNING: keeping dependencies other packages need"
fi
[ -n "$REMOVE" ] && pkg_remove $REMOVE
for P in $CLAM; do
    pkg_installed "$P" && LEFT="\${LEFT:-} $P"
done
rm -rf ${ANTIVIRUS_HOST_LIB_DIR} ${ANTIVIRUS_HOST_CONFIG_DIR} ${ANTIVIRUS_HOST_RUNS_DIR}
rmdir ${ANTIVIRUS_HOST_QUARANTINE_DIR} ${ANTIVIRUS_HOST_STATE_DIR} 2> /dev/null || true
# Shared Decabill parents go only when no other add-on uses them.
rmdir /etc/decabill /usr/local/lib/decabill /var/lib/decabill 2> /dev/null || true
} >> /var/log/decabill-antivirus-install.log 2>&1
# A package Decabill installed is still there: the removal failed. ClamAV the customer had before stays on purpose.
[ -n "\${LEFT:-}" ] && { echo "@@left-packages\${LEFT}"; exit 1; }
echo ${ANTIVIRUS_UNINSTALLED_MARKER}`;
}

/** Turns scheduled scans off (add-on deactivation keeps ClamAV but nothing Decabill scheduled keeps running). */
export function buildAntivirusDisableScheduleScript(): string {
  return `systemctl disable --now ${ANTIVIRUS_SCHEDULED_UNIT}.timer 2> /dev/null || true
rm -f /etc/systemd/system/${ANTIVIRUS_SCHEDULED_UNIT}.timer
[ -d ${ANTIVIRUS_HOST_CONFIG_DIR} ] && echo 'frequency=off' > ${ANTIVIRUS_HOST_CONFIG_DIR}/schedule || true
systemctl daemon-reload 2> /dev/null || true
echo SCHEDULE_DISABLED`;
}

/**
 * Status of the host: `@@status` key=value lines (engine, databases, units, scanner mode, schedule, quarantine count),
 * then `@@scans` with one `scan <id> <kind> <started> <state> <exit|-> <infected|-> <scanned|->` line per recent scan.
 */
export function buildAntivirusStatusScript(): string {
  return `${LOAD_ENV}
echo "@@status"
if command -v clamscan > /dev/null 2>&1; then echo installed=1; else echo installed=0; fi
echo "engine=$(clamscan --version 2> /dev/null | sed -n 1p | base64 -w0)"
for DB in main daily bytecode; do
    F=""
    for E in cld cvd; do [ -f /var/lib/clamav/$DB.$E ] && { F=/var/lib/clamav/$DB.$E; break; }; done
    [ -n "$F" ] && echo "db_$DB=$(sigtool --info "$F" 2> /dev/null | grep -E '^(Version|Build time|Signatures):' | base64 -w0) $(stat -c %Y "$F")"
done
echo "clamd_unit=\${CLAMD_UNIT:-}"
if [ -n "\${CLAMD_UNIT:-}" ] && systemctl is-active --quiet "$CLAMD_UNIT"; then echo clamd_active=1; else echo clamd_active=0; fi
echo "freshclam_unit=\${FRESHCLAM_UNIT:-}"
if [ -n "\${FRESHCLAM_UNIT:-}" ] && systemctl is-active --quiet "$FRESHCLAM_UNIT"; then echo freshclam_active=1; else echo freshclam_active=0; fi
echo "checks=$(grep -E '^Checks[[:space:]]' "\${FRESHCLAM_CONF:-/dev/null}" 2> /dev/null | awk '{print $2}' | sed -n 1p)"
echo "scanner_mode=$(cat ${ANTIVIRUS_HOST_CONFIG_DIR}/scanner-mode 2> /dev/null)"
echo "mem_kb=$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)"
echo "schedule=$(tr '\\n' ';' 2> /dev/null < ${ANTIVIRUS_HOST_CONFIG_DIR}/schedule)"
if systemctl is-enabled --quiet ${ANTIVIRUS_SCHEDULED_UNIT}.timer 2> /dev/null; then echo timer_active=1; else echo timer_active=0; fi
echo "scheduled_paths=$(base64 -w0 2> /dev/null < ${ANTIVIRUS_HOST_CONFIG_DIR}/scheduled-paths)"
echo "quarantine=$(find ${ANTIVIRUS_HOST_QUARANTINE_DIR} -maxdepth 1 -name '*.meta' 2> /dev/null | wc -l)"
echo "@@scans"
D=${ANTIVIRUS_HOST_RUNS_DIR}
if [ -d "$D" ]; then
    for M in $(ls -t "$D"/*.meta 2> /dev/null | sed -n '1,${ANTIVIRUS_HOST_SCAN_LIMIT}p'); do
        ID="$(basename "$M" .meta)"
        case "$ID" in '' | *[!a-f0-9-]*) continue ;; esac
        KIND="$(sed -n 's/^kind=//p' "$M" | sed -n 1p)"
        START="$(sed -n 's/^started=//p' "$M" | sed -n 1p)"
        if [ -f "$D/$ID.exit" ]; then
            S=exited
            C="$(tr -dc 0-9 2> /dev/null < "$D/$ID.exit")"
        elif systemctl is-active --quiet "decabill-antivirus-$ID" 2> /dev/null; then
            S=running
        elif [ "$KIND" = scheduled ] && systemctl is-active --quiet ${ANTIVIRUS_SCHEDULED_UNIT}.service 2> /dev/null; then
            S=running
        else
            S=lost
        fi
        INF="$(grep -a -m 1 '^Infected files:' "$D/$ID.log" 2> /dev/null | tr -dc 0-9)"
        SCN="$(grep -a -m 1 '^Scanned files:' "$D/$ID.log" 2> /dev/null | tr -dc 0-9)"
        echo "scan $ID \${KIND:-manual} \${START:-0} $S \${C:--} \${INF:--} \${SCN:--}"
        C=""
    done
fi
echo "@@end"`;
}

/**
 * Findings of one scan, capped: one `f <lineB64> <previousLineB64|-> <device:inode|->` line per `FOUND` line of the
 * log, then `@@count <n>`. The previous line lets the parser drop records a file name with a line break split; the
 * identity (only for canonical regular files) is checked again before a file is quarantined or deleted.
 */
export function buildAntivirusFindingsScript(scanId: string): string {
  assertUuid(scanId);

  return `F=${ANTIVIRUS_HOST_RUNS_DIR}/${scanId}.log
[ -f "$F" ] || exit 3
PREV=""
N=0
while IFS= read -r L || [ -n "$L" ]; do
    case "$L" in
        *' FOUND')
            if [ $N -lt ${ANTIVIRUS_MAX_FINDINGS} ]; then
                P="\${L% FOUND}"
                P="\${P%: *}"
                ID=-
                if [ -f "$P" ] && [ "$(realpath -e -- "$P" 2> /dev/null)" = "$P" ]; then ID="$(stat -c '%d:%i' -- "$P")"; fi
                B="$(printf '%s' "$PREV" | base64 -w0)"
                echo "f $(printf '%s' "$L" | base64 -w0) \${B:--} $ID"
            fi
            N=$((N + 1))
            ;;
    esac
    PREV="$L"
done < "$F"
echo "@@count $N"`;
}

/** Command run detached for a manual scan (the runner reads the paths as arguments). */
export function buildAntivirusManualScanCommand(scanId: string, paths: readonly string[]): string {
  assertUuid(scanId);

  return `${LOAD_ENV}
[ -x ${ANTIVIRUS_SCAN_RUNNER} ] || { echo "scan runner missing"; exit 2; }
exec ${ANTIVIRUS_SCAN_RUNNER} run ${scanId} manual ${paths.map((path) => shellSingleQuote(path)).join(' ')}`;
}

/** Stops a running scan (manual: its transient unit; scheduled: the scheduled scan service). */
export function buildAntivirusCancelScanScript(scanId: string, kind: 'manual' | 'scheduled'): string {
  assertUuid(scanId);

  const unit = kind === 'scheduled' ? `${ANTIVIRUS_SCHEDULED_UNIT}.service` : `decabill-antivirus-${scanId}`;

  return `systemctl stop ${unit} 2> /dev/null || true
[ -f ${ANTIVIRUS_HOST_RUNS_DIR}/${scanId}.exit ] || echo 143 > ${ANTIVIRUS_HOST_RUNS_DIR}/${scanId}.exit
echo SCAN_CANCELED`;
}

/** Deletes host scan files older than `days` (next to the retention of the scan rows). */
export function buildAntivirusCleanupScript(days: number): string {
  const safeDays = Math.max(1, Math.min(3650, Math.floor(days)));

  return `[ -d ${ANTIVIRUS_HOST_RUNS_DIR} ] && find ${ANTIVIRUS_HOST_RUNS_DIR} -maxdepth 1 -type f -mtime +${safeDays} -delete || true`;
}

/**
 * Updates the signatures now: freshclam's service holds the database lock, so it is stopped for the manual run and
 * started again; a running clamd reloads the new databases.
 */
export function buildAntivirusUpdateSignaturesScript(): string {
  return `${LOAD_ENV}
command -v freshclam > /dev/null 2>&1 || exit 127
systemctl stop "\${FRESHCLAM_UNIT:-clamav-freshclam}" 2> /dev/null || true
freshclam --stdout --no-warnings 2>&1 | tail -n 40
CODE=\${PIPESTATUS[0]}
systemctl start "\${FRESHCLAM_UNIT:-clamav-freshclam}" 2> /dev/null || true
if [ -n "\${CLAMD_UNIT:-}" ] && systemctl is-active --quiet "$CLAMD_UNIT"; then clamdscan --config-file="$CLAMD_CONF" --reload > /dev/null 2>&1 || true; fi
echo "@@exit $CODE"
exit $CODE`;
}

/** freshclam `Checks` (database checks per day), then a restart of the update service. */
export function buildAntivirusChecksPerDayScript(checks: number): string {
  const safe = Math.max(1, Math.min(50, Math.floor(checks)));

  return `set -e
${LOAD_ENV}
[ -n "\${FRESHCLAM_CONF:-}" ] && [ -f "$FRESHCLAM_CONF" ] || exit 3
sed -i '/^Checks[[:space:]]/d' "$FRESHCLAM_CONF"
echo "Checks ${safe}" >> "$FRESHCLAM_CONF"
systemctl restart "\${FRESHCLAM_UNIT:-clamav-freshclam}" || true
echo CHECKS_SET`;
}

/** Switches the resident scanner (clamd) on or off; scans use it whenever it runs. */
export function buildAntivirusScannerModeScript(mode: AntivirusScannerMode): string {
  const enable = mode === 'daemon';

  return `set -e
${LOAD_ENV}
[ -n "\${CLAMD_UNIT:-}" ] || exit 3
echo ${enable ? 'daemon' : 'on-demand'} > ${ANTIVIRUS_HOST_CONFIG_DIR}/scanner-mode
${enable ? 'systemctl enable --now "$CLAMD_UNIT"' : 'systemctl disable --now "$CLAMD_UNIT" 2> /dev/null || true'}
echo SCANNER_MODE_SET`;
}

export interface AntivirusScheduleInput {
  frequency: AntivirusScheduleFrequency;
  /** `HH:MM` (server time). */
  time: string;
  /** 1 (Monday) … 7 (Sunday), weekly only. */
  weekday: number;
  /** Empty: full system scan. */
  paths: readonly string[];
}

const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** systemd `OnCalendar` of a schedule (null when off). Input is validated by the caller. */
export function antivirusScheduleOnCalendar(schedule: AntivirusScheduleInput): string | null {
  if (schedule.frequency === 'off') {
    return null;
  }

  const prefix = schedule.frequency === 'weekly' ? `${WEEKDAY_NAMES[schedule.weekday - 1] ?? 'Mon'} ` : '';

  return `${prefix}*-*-* ${schedule.time}:00`;
}

/** Writes the schedule and scan paths and (re)creates or removes the timer. */
export function buildAntivirusScheduleScript(schedule: AntivirusScheduleInput): string {
  const onCalendar = antivirusScheduleOnCalendar(schedule);
  const paths = Buffer.from(schedule.paths.map((path) => `${path}\n`).join(''), 'utf-8').toString('base64');
  const state = `frequency=${schedule.frequency}\ntime=${schedule.time}\nweekday=${schedule.weekday}\n`;

  return `set -e
[ -x ${ANTIVIRUS_SCAN_RUNNER} ] || exit 3
printf '%s' ${shellSingleQuote(Buffer.from(state, 'utf-8').toString('base64'))} | base64 -d > ${ANTIVIRUS_HOST_CONFIG_DIR}/schedule
printf '%s' ${shellSingleQuote(paths)} | base64 -d > ${ANTIVIRUS_HOST_CONFIG_DIR}/scheduled-paths
${
  onCalendar
    ? `cat > /etc/systemd/system/${ANTIVIRUS_SCHEDULED_UNIT}.timer << 'TIMER_EOF'
[Unit]
Description=Decabill scheduled antivirus scan

[Timer]
OnCalendar=${onCalendar}
Persistent=true

[Install]
WantedBy=timers.target
TIMER_EOF
systemctl daemon-reload
systemctl enable --now ${ANTIVIRUS_SCHEDULED_UNIT}.timer
systemctl restart ${ANTIVIRUS_SCHEDULED_UNIT}.timer`
    : `systemctl disable --now ${ANTIVIRUS_SCHEDULED_UNIT}.timer 2> /dev/null || true
rm -f /etc/systemd/system/${ANTIVIRUS_SCHEDULED_UNIT}.timer
systemctl daemon-reload`
}
echo SCHEDULE_SET`;
}

/**
 * Moves a detected file into the quarantine (root-only directory, file mode 0600) with its original path, mode and
 * owner. Refuses paths with a symlink anywhere, anything but regular files, files that changed since the scan
 * (`identity`) and files the scanner no longer reports (see {@link ANTIVIRUS_FILE_EXIT}).
 */
export function buildAntivirusQuarantineScript(params: {
  entryId: string;
  path: string;
  signature: string;
  identity: string;
}): string {
  assertUuid(params.entryId);
  assertIdentity(params.identity);

  const q = ANTIVIRUS_HOST_QUARANTINE_DIR;
  const pathB64 = Buffer.from(params.path, 'utf-8').toString('base64');
  const sigB64 = Buffer.from(params.signature, 'utf-8').toString('base64');

  return `${LOAD_ENV}
${PATH_CHECK_FUNCTIONS}
umask 077
P="$(printf '%s' ${shellSingleQuote(pathB64)} | base64 -d)"
if [ ! -e "$P" ] && [ ! -L "$P" ]; then echo "@@missing"; exit ${ANTIVIRUS_FILE_EXIT.missing}; fi
av_canonical "$P" && [ -f "$P" ] || { echo "@@unsafe"; exit ${ANTIVIRUS_FILE_EXIT.unsafe}; }
case "$P" in /proc/* | /sys/* | /dev/* | /run/* | ${ANTIVIRUS_HOST_STATE_DIR}/*) echo "@@protected"; exit ${ANTIVIRUS_FILE_EXIT.protected} ;; esac
[ "$(av_identity "$P")" = ${shellSingleQuote(params.identity)} ] || { echo "@@changed"; exit ${ANTIVIRUS_FILE_EXIT.changed}; }
av_infected "$P" || { echo "@@clean"; exit ${ANTIVIRUS_FILE_EXIT.notInfected}; }
set -e
mkdir -p ${q}
chmod 700 ${ANTIVIRUS_HOST_STATE_DIR} ${q}
STAT="$(stat -c '%a %u %g %s' -- "$P")"
mv -f -T -- "$P" ${q}/${params.entryId}.bin
chown root:root ${q}/${params.entryId}.bin
chmod 600 ${q}/${params.entryId}.bin
{
    echo "path=${pathB64}"
    echo "signature=${sigB64}"
    echo "quarantined=$(date +%s)"
    echo "stat=$STAT"
} > ${q}/${params.entryId}.meta
echo "@@quarantined"`;
}

/**
 * Puts a quarantined file back: never into a system location, never over an existing file, only into a folder whose
 * path has no symlink and that belongs to root or the file's original owner.
 */
export function buildAntivirusRestoreScript(entryId: string): string {
  assertUuid(entryId);

  const q = ANTIVIRUS_HOST_QUARANTINE_DIR;

  return `${PATH_CHECK_FUNCTIONS}
M=${q}/${entryId}.meta
[ -f "$M" ] && [ -f ${q}/${entryId}.bin ] || { echo "@@missing"; exit ${ANTIVIRUS_FILE_EXIT.missing}; }
P="$(sed -n 's/^path=//p' "$M" | sed -n 1p | base64 -d)"
case "$P" in /?*) ;; *) echo "@@unsafe"; exit ${ANTIVIRUS_FILE_EXIT.unsafe} ;; esac
[ "$P" = "$(printf '%s' "$P" | tr -d '\\000-\\037\\177')" ] || { echo "@@unsafe"; exit ${ANTIVIRUS_FILE_EXIT.unsafe}; }
av_protected "$P" && { echo "@@protected"; exit ${ANTIVIRUS_FILE_EXIT.protected}; }
if [ -e "$P" ] || [ -L "$P" ]; then echo "@@exists"; exit ${ANTIVIRUS_FILE_EXIT.exists}; fi
D="$(dirname -- "$P")"
[ -d "$D" ] || { echo "@@noparent"; exit ${ANTIVIRUS_FILE_EXIT.noParent}; }
av_canonical "$D" || { echo "@@unsafe"; exit ${ANTIVIRUS_FILE_EXIT.unsafe}; }
read -r MODE OWNER GROUP SIZE <<< "$(sed -n 's/^stat=//p' "$M" | sed -n 1p)"
DIR_OWNER="$(stat -c %u -- "$D")"
[ "$DIR_OWNER" = 0 ] || [ "$DIR_OWNER" = "$OWNER" ] || { echo "@@unsafe"; exit ${ANTIVIRUS_FILE_EXIT.unsafe}; }
set -e
mv -f -T -- ${q}/${entryId}.bin "$P"
case "$OWNER$GROUP" in '' | *[!0-9]*) ;; *) chown "$OWNER:$GROUP" -- "$P" ;; esac
case "$MODE" in '' | *[!0-7]*) ;; *) chmod "$MODE" -- "$P" ;; esac
rm -f "$M"
echo "@@restored"`;
}

/** Deletes a quarantined file for good. */
export function buildAntivirusDeleteQuarantinedScript(entryId: string): string {
  assertUuid(entryId);

  return `rm -f ${ANTIVIRUS_HOST_QUARANTINE_DIR}/${entryId}.bin ${ANTIVIRUS_HOST_QUARANTINE_DIR}/${entryId}.meta
echo "@@deleted"`;
}

/**
 * Deletes a detected file in place, with the checks of the quarantine plus no system locations
 * (see {@link ANTIVIRUS_FILE_EXIT}).
 */
export function buildAntivirusDeleteFileScript(params: { path: string; identity: string }): string {
  assertIdentity(params.identity);

  const pathB64 = Buffer.from(params.path, 'utf-8').toString('base64');

  return `${LOAD_ENV}
${PATH_CHECK_FUNCTIONS}
P="$(printf '%s' ${shellSingleQuote(pathB64)} | base64 -d)"
if [ ! -e "$P" ] && [ ! -L "$P" ]; then echo "@@missing"; exit ${ANTIVIRUS_FILE_EXIT.missing}; fi
av_canonical "$P" && [ -f "$P" ] || { echo "@@unsafe"; exit ${ANTIVIRUS_FILE_EXIT.unsafe}; }
av_protected "$P" && { echo "@@protected"; exit ${ANTIVIRUS_FILE_EXIT.protected}; }
[ "$(av_identity "$P")" = ${shellSingleQuote(params.identity)} ] || { echo "@@changed"; exit ${ANTIVIRUS_FILE_EXIT.changed}; }
av_infected "$P" || { echo "@@clean"; exit ${ANTIVIRUS_FILE_EXIT.notInfected}; }
rm -f -- "$P"
echo "@@deleted"`;
}

/** Lists the quarantine: `q <id> <pathB64> <signatureB64> <quarantinedEpoch> <sizeBytes>` per entry. */
export function buildAntivirusQuarantineListScript(): string {
  return `Q=${ANTIVIRUS_HOST_QUARANTINE_DIR}
[ -d "$Q" ] || exit 0
for M in "$Q"/*.meta; do
    [ -f "$M" ] || continue
    ID="$(basename "$M" .meta)"
    case "$ID" in '' | *[!a-f0-9-]*) continue ;; esac
    P="$(sed -n 's/^path=//p' "$M" | sed -n 1p)"
    S="$(sed -n 's/^signature=//p' "$M" | sed -n 1p)"
    T="$(sed -n 's/^quarantined=//p' "$M" | sed -n 1p)"
    Z="$(stat -c %s "$Q/$ID.bin" 2> /dev/null || echo 0)"
    echo "q $ID \${P:--} \${S:--} \${T:-0} $Z"
done`;
}

function assertIdentity(value: string): void {
  if (!/^\d{1,20}:\d{1,20}$/.test(value)) {
    throw new Error('Invalid file identity');
  }
}

function assertUuid(value: string): void {
  if (!ANTIVIRUS_UUID_PATTERN.test(value)) {
    throw new Error('Invalid id');
  }
}
