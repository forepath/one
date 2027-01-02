import {
  buildHostPackageLockScript,
  buildHostPackageManagerScript,
  shellSingleQuote,
} from '@forepath/decabill/backend/util-contributor-host';

import { ANTIVIRUS_ENV_FILE } from '../constants/antivirus-script-parts.constants';
import { ANTIVIRUS_READY_MARKER } from '../constants/antivirus-setup-scripts.constants';
import { ANTIVIRUS_UNINSTALLED_MARKER } from '../constants/antivirus-setup-scripts.constants';
import { ANTIVIRUS_INSTALLED_PACKAGES_FILE } from '../constants/antivirus-setup-scripts.constants';
import { ANTIVIRUS_SCAN_RUNNER_SCRIPT } from '../constants/antivirus-setup-scripts.constants';
import {
  ANTIVIRUS_DAEMON_MIN_MEMORY_KB,
  ANTIVIRUS_HOST_CONFIG_DIR,
  ANTIVIRUS_HOST_LIB_DIR,
  ANTIVIRUS_HOST_QUARANTINE_DIR,
  ANTIVIRUS_HOST_RUNS_DIR,
  ANTIVIRUS_HOST_STATE_DIR,
  ANTIVIRUS_SCAN_RUNNER,
  ANTIVIRUS_SCHEDULED_UNIT,
  type AntivirusScannerModeSetting,
} from '../constants/antivirus.constants';

const LOG_FUNCTION = `log() { echo "[$(date +'%Y-%m-%d %H:%M:%S')] $*"; }`;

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
cat > ${ANTIVIRUS_ENV_FILE} << ENV_EOF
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
