import { UPDATE_MANAGER_APT_ORIGINS_FILE, UPDATE_MANAGER_HOST_DIR } from './update-manager-host.constants';
import { UPDATE_MANAGER_MAX_HISTORY_ENTRIES, UPDATE_MANAGER_UNSUPPORTED_MANAGERS } from './update-manager.constants';

/**
 * Read-only host probe of the Update Manager (pure builders and parsers; exported for tests). One script prints every
 * section behind an `@@<name>` marker line; the package lists are read from the local caches (`apt list`, `dnf -C`),
 * so the probe is fast and never changes the host. Snap, Flatpak and Homebrew ask their stores with a time limit.
 */

/**
 * Homebrew prefixes: the shared one (`/home/linuxbrew/.linuxbrew`, any non-root owner) and per-user ones
 * (`/home/<user>/.linuxbrew`, owned by that user, as are its `bin/brew`). First match wins.
 */
export const BREW_DETECT_SCRIPT = [
  'BREW_BIN=; BREW_OWNER=',
  'for B in /home/linuxbrew/.linuxbrew/bin/brew /home/*/.linuxbrew/bin/brew; do',
  '  [ -x "$B" ] && [ ! -L "$B" ] || continue',
  '  P="$(dirname "$(dirname "$B")")"',
  '  O="$(stat -c %U "$P" 2> /dev/null || true)"',
  '  case "$O" in ""|root|*[!a-z0-9_-]*) continue ;; esac',
  '  [ "$(stat -c %U "$B" 2> /dev/null)" = "$O" ] || continue',
  '  [ "$P" = /home/linuxbrew/.linuxbrew ] || [ "$P" = "/home/$O/.linuxbrew" ] || continue',
  '  BREW_BIN="$B"; BREW_OWNER="$O"; break',
  'done',
].join('\n');

/**
 * Runs brew as the prefix owner (Homebrew refuses root) with a clean environment, without auto-updating taps, and
 * without any of root's descriptors: the package lock (fd 9) is closed, stdin is /dev/null and output goes through a
 * pipe (the user process never holds the root-owned run log).
 */
export const BREW_RUN_FUNCTION = [
  'brew_run() {',
  '  local H; H="$(getent passwd "$BREW_OWNER" | cut -d: -f6)"',
  '  runuser -u "$BREW_OWNER" -- env -i HOME="$H" USER="$BREW_OWNER" LOGNAME="$BREW_OWNER" LANG=C.UTF-8 PATH="$(dirname "$BREW_BIN"):/usr/local/bin:/usr/bin:/bin" HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_ENV_HINTS=1 HOMEBREW_NO_ANALYTICS=1 "$BREW_BIN" "$@" 9>&- < /dev/null 2>&1 | cat',
  '}',
].join('\n');

/** Network-bound listings (snap store, flatpak remotes, brew) stop after this many seconds. */
const STORE_TIMEOUT_SECONDS = 45;

/**
 * Reads the state of the server and never changes it. Every section starts with a line `@@<name>`. Package lists come
 * from the local caches (`apt list`, `dnf -C`), so that it is fast.
 */
export const UPDATE_MANAGER_OVERVIEW_SCRIPT = [
  'export LC_ALL=C',
  BREW_DETECT_SCRIPT,
  BREW_RUN_FUNCTION,
  'echo @@os',
  '(. /etc/os-release 2> /dev/null && printf \'%s\\t%s\\t%s\\n\' "${ID:-}" "${VERSION_ID:-}" "${PRETTY_NAME:-}") || true',
  'echo @@tooling',
  `if [ -f ${UPDATE_MANAGER_HOST_DIR}/installed ]; then echo installed; else echo missing; fi`,
  'echo @@managers',
  'command -v apt-get > /dev/null 2>&1 && echo apt',
  'command -v dnf > /dev/null 2>&1 && echo dnf',
  'command -v snap > /dev/null 2>&1 && echo snap',
  'command -v flatpak > /dev/null 2>&1 && echo flatpak',
  '[ -n "$BREW_BIN" ] && printf \'brew\\t%s\\n\' "$BREW_OWNER"',
  ...UPDATE_MANAGER_UNSUPPORTED_MANAGERS.map((name) => `command -v ${name} > /dev/null 2>&1 && echo ${name}`),
  'if command -v apt-get > /dev/null 2>&1; then',
  '  echo @@apt-upgradable; apt list --upgradable 2> /dev/null || true',
  '  echo @@apt-held; apt-mark showhold 2> /dev/null || true',
  'fi',
  'if command -v dnf > /dev/null 2>&1; then',
  // repoquery prints one line per package (check-update wraps long names when stdout is not a terminal).
  '  echo @@dnf-updates; dnf -q -C repoquery --upgrades --latest-limit 1 --qf \'%{name}.%{arch} %{evr} %{repoid}\' 2> /dev/null; echo "@@dnf-exit $?"',
  '  echo @@dnf-security; dnf -q -C updateinfo list --security --updates 2> /dev/null || true',
  '  echo @@dnf-held; dnf -q -C versionlock list 2> /dev/null || true',
  'fi',
  'if command -v snap > /dev/null 2>&1; then',
  `  echo @@snap-updates; timeout ${STORE_TIMEOUT_SECONDS} snap refresh --list 2> /dev/null || true`,
  `  echo @@snap-installed; snap list 2> /dev/null | tail -n +2 | awk '{print $1}' || true`,
  'fi',
  'if command -v flatpak > /dev/null 2>&1; then',
  `  echo @@flatpak-updates; timeout ${STORE_TIMEOUT_SECONDS} flatpak remote-ls --system --updates --columns=application,version,branch,origin 2> /dev/null || true`,
  'fi',
  'if [ -n "$BREW_BIN" ]; then',
  `  echo @@brew-outdated; timeout ${STORE_TIMEOUT_SECONDS} brew_run outdated --json=v2 2> /dev/null || true`,
  'fi',
  'echo @@reboot',
  'R=no',
  '[ -f /var/run/reboot-required ] && R=yes',
  'if command -v dnf > /dev/null 2>&1 && dnf -q needs-restarting --help > /dev/null 2>&1; then dnf -q needs-restarting -r > /dev/null 2>&1; [ $? -eq 1 ] && R=yes; fi',
  'K="$(ls -1 /boot/vmlinuz-* 2> /dev/null | sed \'s#^/boot/vmlinuz-##\' | grep -v rescue | sort -V | tail -n 1)"',
  '[ -n "$K" ] && [ "$K" != "$(uname -r)" ] && R=yes',
  'echo "$R"',
  "[ -f /var/run/reboot-required.pkgs ] && sort -u /var/run/reboot-required.pkgs | awk 'NR <= 50'",
  'echo @@auto',
  'if command -v apt-get > /dev/null 2>&1; then',
  '  if command -v unattended-upgrade > /dev/null 2>&1; then',
  '    V="$(apt-config dump APT::Periodic::Unattended-Upgrade 2> /dev/null | sed -n \'s/.*"\\(.*\\)".*/\\1/p\' | tail -n 1)"',
  `    if [ "$V" != "1" ]; then echo off; elif grep -q 'decabill-mode all' ${UPDATE_MANAGER_APT_ORIGINS_FILE} 2> /dev/null; then echo all; else echo security; fi`,
  '  else echo unavailable; fi',
  'elif command -v dnf > /dev/null 2>&1; then',
  '  if [ -f /etc/dnf/automatic.conf ]; then',
  '    if systemctl is-enabled dnf-automatic.timer > /dev/null 2>&1; then',
  '      T="$(sed -n \'s/^upgrade_type *= *//p\' /etc/dnf/automatic.conf | tail -n 1)"',
  '      if [ "$T" = security ]; then echo security; else echo all; fi',
  '    else echo off; fi',
  '  else echo unavailable; fi',
  'else echo unavailable; fi',
  'echo @@end',
].join('\n');

/** Host package transactions (apt history log or dnf history), newest first. */
export const UPDATE_MANAGER_HISTORY_SCRIPT = [
  'export LC_ALL=C',
  'if [ -f /var/log/apt/history.log ]; then',
  '  echo @@apt-history',
  `  tail -n 4000 /var/log/apt/history.log`,
  'elif command -v dnf > /dev/null 2>&1; then',
  '  echo @@dnf-history',
  `  dnf -q history list 2> /dev/null | awk 'NR <= ${UPDATE_MANAGER_MAX_HISTORY_ENTRIES + 2}'`,
  'fi',
  'echo @@end',
].join('\n');
