/** Printed by a finished install of the tooling (the run then counts as success). */
export const UPDATE_MANAGER_TOOLING_READY = 'UPDATE_MANAGER_READY';

export const LOG_FUNCTION = 'log() { echo "[$(date \'+%Y-%m-%d %H:%M:%S\')] $*"; }';

export const APT_ENV = [
  'export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a NEEDRESTART_SUSPEND=1 LC_ALL=C',
  'APT="apt-get -q -y -o DPkg::Lock::Timeout=600 -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold"',
].join('\n');

/**
 * Finishes an interrupted dpkg run first (e.g. a task stopped after 12 hours): otherwise every later apt call fails
 * with "dpkg was interrupted". Runs inside the package lock.
 */
export const DPKG_RECOVER =
  'if command -v dpkg > /dev/null 2>&1; then dpkg --force-confdef --force-confold --configure -a || log "WARNING: dpkg --configure -a failed"; fi';

/** Printed (exit 4) when a Network Manager change waits for confirmation: the reboot is refused. */
export const UPDATE_MANAGER_NETWORK_PENDING_MARKER = 'NETWORK_CHANGE_PENDING';

/**
 * Keeps held packages out of a package list (`--only-upgrade` with a held package aborts the whole run): the list is
 * read from `$1...` and written to `SEL`.
 */
export const APT_DROP_HELD = [
  'um_drop_held() {',
  "  local HELD; HELD=\" $(apt-mark showhold 2> /dev/null | tr '\\n' ' ') \"",
  '  SEL=""',
  '  for P in "$@"; do case "$HELD" in *" $P "*) log "Skipping held package $P" ;; *) SEL="$SEL $P" ;; esac; done',
  '}',
].join('\n');
