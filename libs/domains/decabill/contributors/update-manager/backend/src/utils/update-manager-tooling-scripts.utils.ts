import { shellSingleQuote } from '@forepath/decabill/backend/util-contributor-host';

import {
  UPDATE_MANAGER_APT_AUTO_FILE,
  UPDATE_MANAGER_APT_ORIGINS_FILE,
  UPDATE_MANAGER_HOST_DIR,
} from '../constants/update-manager-host.constants';
import { UPDATE_MANAGER_TOOLING_PACKAGES } from '../constants/update-manager-packages.constants';
import { UPDATE_MANAGER_TOOLING_READY } from '../constants/update-manager-run-scripts.constants';
import type { UpdateManagerAutomaticMode } from '../constants/update-manager.constants';

/** Shell function `um_set_auto <off|security|all>` (needs `HOST_PKG` and `log`). */
export function buildAutomaticUpdatesFunction(): string {
  return `um_set_auto() {
  mkdir -p ${UPDATE_MANAGER_HOST_DIR} && chmod 700 ${UPDATE_MANAGER_HOST_DIR}
  if [ "$HOST_PKG" = apt ]; then
    command -v unattended-upgrade > /dev/null 2>&1 || { log "ERROR: unattended-upgrades is not installed"; return 1; }
    V=1; [ "$1" = off ] && V=0
    printf 'APT::Periodic::Update-Package-Lists "1";\\nAPT::Periodic::Unattended-Upgrade "%s";\\n' "$V" > ${UPDATE_MANAGER_APT_AUTO_FILE}
    if [ "$1" = all ]; then
      printf '%s\\n' '// decabill-mode all' '#clear Unattended-Upgrade::Origins-Pattern;' 'Unattended-Upgrade::Origins-Pattern { "origin=*"; };' > ${UPDATE_MANAGER_APT_ORIGINS_FILE}
    elif [ "$1" = security ]; then
      printf '%s\\n' '// decabill-mode security' '#clear Unattended-Upgrade::Origins-Pattern;' 'Unattended-Upgrade::Origins-Pattern { "origin=\${distro_id},archive=\${distro_codename}-security"; "origin=\${distro_id},codename=\${distro_codename}-security"; };' > ${UPDATE_MANAGER_APT_ORIGINS_FILE}
    else
      rm -f ${UPDATE_MANAGER_APT_ORIGINS_FILE}
    fi
  else
    [ -f /etc/dnf/automatic.conf ] || { log "ERROR: dnf-automatic is not installed"; return 1; }
    T=default; [ "$1" = security ] && T=security
    sed -i -E "s/^upgrade_type *=.*/upgrade_type = $T/; s/^apply_updates *=.*/apply_updates = yes/" /etc/dnf/automatic.conf
    if [ "$1" = off ]; then systemctl disable --now dnf-automatic.timer; else systemctl enable --now dnf-automatic.timer; fi
  fi
  printf '%s\\n' "$1" > ${UPDATE_MANAGER_HOST_DIR}/automatic-updates
  log "Automatic updates: $1"
}`;
}

/**
 * Installs the missing tooling (apt: unattended-upgrades; dnf: dnf-automatic, the versionlock and needs-restarting
 * plugins), records what Decabill installed (only that is removed again) and applies the default automatic-updates mode
 * when Decabill never set one on this host.
 */
export function buildToolingInstall(defaultMode: UpdateManagerAutomaticMode | undefined): string {
  const mode = defaultMode ?? 'security';

  return `mkdir -p ${UPDATE_MANAGER_HOST_DIR} && chmod 700 ${UPDATE_MANAGER_HOST_DIR}
NEW=""
if [ "$HOST_PKG" = apt ]; then
  for P in ${UPDATE_MANAGER_TOOLING_PACKAGES.apt.join(' ')}; do case "$(dpkg-query -W -f='\${Status}' "$P" 2> /dev/null)" in *' ok installed') ;; *) NEW="$NEW $P" ;; esac; done
else
  for P in ${UPDATE_MANAGER_TOOLING_PACKAGES.dnf.join(' ')}; do rpm -q "$P" > /dev/null 2>&1 || NEW="$NEW $P"; done
fi
if [ -n "$NEW" ]; then
  log "Installing:$NEW"
  pkg_update
  # shellcheck disable=SC2086
  pkg_install $NEW
  for P in $NEW; do grep -qx "$P" ${UPDATE_MANAGER_HOST_DIR}/installed-packages 2> /dev/null || echo "$P" >> ${UPDATE_MANAGER_HOST_DIR}/installed-packages; done
else
  log "Tooling already present"
fi
if [ ! -f ${UPDATE_MANAGER_HOST_DIR}/automatic-updates ]; then um_set_auto ${shellSingleQuote(mode)}; fi
date -u +%Y-%m-%dT%H:%M:%SZ > ${UPDATE_MANAGER_HOST_DIR}/installed
echo ${UPDATE_MANAGER_TOOLING_READY}`;
}

/**
 * Removes only what Decabill installed and its own files. The package managers and the customer's automatic-updates
 * setting of the distribution stay; Decabill's origin override goes, so unattended-upgrades follows the distribution
 * default again.
 */
export function buildToolingUninstall(): string {
  return `if [ -f ${UPDATE_MANAGER_HOST_DIR}/installed-packages ]; then
  PKGS="$(grep -E '^[A-Za-z0-9_][A-Za-z0-9_.+-]*$' ${UPDATE_MANAGER_HOST_DIR}/installed-packages | tr '\\n' ' ')"
  if [ -n "\${PKGS// /}" ]; then
    log "Removing: $PKGS"
    # shellcheck disable=SC2086
    if [ "$HOST_PKG" = apt ]; then $APT remove --no-auto-remove $PKGS; else dnf -y remove --noautoremove $PKGS; fi
  fi
fi
rm -f ${UPDATE_MANAGER_APT_AUTO_FILE} ${UPDATE_MANAGER_APT_ORIGINS_FILE}
rm -rf ${UPDATE_MANAGER_HOST_DIR}
log "Update Manager tooling removed"`;
}
