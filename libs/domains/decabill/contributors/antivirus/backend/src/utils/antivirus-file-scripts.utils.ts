import { shellSingleQuote } from '@forepath/decabill/backend/util-contributor-host';

import { ANTIVIRUS_FILE_EXIT } from '../constants/antivirus-file-scripts.constants';
import { ANTIVIRUS_PROTECTED_PREFIXES } from '../constants/antivirus-file-scripts.constants';
import { ANTIVIRUS_LOAD_ENV } from '../constants/antivirus-script-parts.constants';
import { ANTIVIRUS_HOST_QUARANTINE_DIR, ANTIVIRUS_HOST_STATE_DIR } from '../constants/antivirus.constants';

import { assertAntivirusId } from './antivirus-script-parts.utils';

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
  assertAntivirusId(params.entryId);
  assertIdentity(params.identity);

  const q = ANTIVIRUS_HOST_QUARANTINE_DIR;
  const pathB64 = Buffer.from(params.path, 'utf-8').toString('base64');
  const sigB64 = Buffer.from(params.signature, 'utf-8').toString('base64');

  return `${ANTIVIRUS_LOAD_ENV}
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
  assertAntivirusId(entryId);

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
  assertAntivirusId(entryId);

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

  return `${ANTIVIRUS_LOAD_ENV}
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
