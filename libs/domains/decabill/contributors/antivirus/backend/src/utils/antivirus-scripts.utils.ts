import { shellSingleQuote } from '@forepath/decabill/backend/util-contributor-host';

import { ANTIVIRUS_LOAD_ENV } from '../constants/antivirus-script-parts.constants';
import {
  ANTIVIRUS_HOST_CONFIG_DIR,
  ANTIVIRUS_HOST_QUARANTINE_DIR,
  ANTIVIRUS_HOST_RUNS_DIR,
  ANTIVIRUS_HOST_SCAN_LIMIT,
  ANTIVIRUS_MAX_FINDINGS,
  ANTIVIRUS_SCAN_RUNNER,
  ANTIVIRUS_SCHEDULED_UNIT,
  type AntivirusScannerMode,
  type AntivirusScheduleFrequency,
} from '../constants/antivirus.constants';

import { assertAntivirusId } from './antivirus-script-parts.utils';

/**
 * Status of the host: `@@status` key=value lines (engine, databases, units, scanner mode, schedule, quarantine count),
 * then `@@scans` with one `scan <id> <kind> <started> <state> <exit|-> <infected|-> <scanned|->` line per recent scan.
 */
export function buildAntivirusStatusScript(): string {
  return `${ANTIVIRUS_LOAD_ENV}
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
  assertAntivirusId(scanId);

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
  assertAntivirusId(scanId);

  return `${ANTIVIRUS_LOAD_ENV}
[ -x ${ANTIVIRUS_SCAN_RUNNER} ] || { echo "scan runner missing"; exit 2; }
exec ${ANTIVIRUS_SCAN_RUNNER} run ${scanId} manual ${paths.map((path) => shellSingleQuote(path)).join(' ')}`;
}

/** Stops a running scan (manual: its transient unit; scheduled: the scheduled scan service). */
export function buildAntivirusCancelScanScript(scanId: string, kind: 'manual' | 'scheduled'): string {
  assertAntivirusId(scanId);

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
  return `${ANTIVIRUS_LOAD_ENV}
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
${ANTIVIRUS_LOAD_ENV}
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
${ANTIVIRUS_LOAD_ENV}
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
