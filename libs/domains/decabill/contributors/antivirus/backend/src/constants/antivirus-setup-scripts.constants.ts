import { ANTIVIRUS_ENV_FILE } from './antivirus-script-parts.constants';
import { ANTIVIRUS_BUSY_EXIT } from './antivirus-script-parts.constants';
import { ANTIVIRUS_HOST_CONFIG_DIR } from './antivirus.constants';
import { ANTIVIRUS_HOST_RUNS_DIR } from './antivirus.constants';
import { ANTIVIRUS_SCHEDULED_UNIT } from './antivirus.constants';
import { ANTIVIRUS_HOST_STATE_DIR } from './antivirus.constants';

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

/** Packages the install added (only these are removed again; ClamAV the customer had before stays). */
export const ANTIVIRUS_INSTALLED_PACKAGES_FILE = `${ANTIVIRUS_HOST_CONFIG_DIR}/installed-packages`;

/** Scan runner installed on the host (manual scans through detached runs, scheduled scans through the timer). */
export const ANTIVIRUS_SCAN_RUNNER_SCRIPT = `#!/bin/bash
# Decabill antivirus scan runner (managed by Decabill, replaced on install).
# Usage: scan.sh scheduled | scan.sh run <run-id> <kind> <path>...
set -u
DIR=${ANTIVIRUS_HOST_RUNS_DIR}
[ -f ${ANTIVIRUS_ENV_FILE} ] && . ${ANTIVIRUS_ENV_FILE}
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
