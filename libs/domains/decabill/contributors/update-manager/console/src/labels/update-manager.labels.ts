import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type { UpdateManagerConfirmation } from '../types/update-manager-tab.types';
import type {
  UpdateManagerAutomaticMode,
  UpdateManagerHistoryEntry,
  UpdateManagerPackageManager,
  UpdateManagerRun,
  UpdateManagerRunAction,
  UpdateManagerRunStatus,
  UpdateManagerUnsupportedManager,
} from '../types/update-manager.types';
import { runTone } from '../utils/update-manager-tab.utils';

/** Labels that several parts of the tab use. */
export const UPDATE_MANAGER_LABELS = {
  check: $localize`:@@update-manager-checkUpdates:Check for updates`,
  installPackages: $localize`:@@update-manager-installPackages:Install packages`,
  removePackages: $localize`:@@update-manager-removePackages:Remove packages`,
  reboot: $localize`:@@update-manager-reboot:Reboot server`,
} as const;

export const UPDATE_MANAGER_MANAGER_LABELS: Record<
  UpdateManagerPackageManager | UpdateManagerUnsupportedManager,
  string
> = {
  apt: $localize`:@@update-manager-managerApt:APT (Debian packages)`,
  dnf: $localize`:@@update-manager-managerDnf:DNF (RPM packages)`,
  snap: $localize`:@@update-manager-managerSnap:Snap`,
  flatpak: $localize`:@@update-manager-managerFlatpak:Flatpak`,
  brew: $localize`:@@update-manager-managerBrew:Homebrew`,
  zypper: $localize`:@@update-manager-managerZypper:Zypper`,
  pacman: $localize`:@@update-manager-managerPacman:Pacman`,
  apk: $localize`:@@update-manager-managerApk:APK`,
};

const ACTION_LABELS: Record<UpdateManagerRunAction, string> = {
  refresh: $localize`:@@update-manager-actionRefresh:Refresh package lists`,
  upgrade: $localize`:@@update-manager-actionUpgrade:Upgrade`,
  install: $localize`:@@update-manager-actionInstall:Install packages`,
  remove: $localize`:@@update-manager-actionRemove:Remove packages`,
  hold: $localize`:@@update-manager-actionHold:Hold packages`,
  unhold: $localize`:@@update-manager-actionUnhold:Release packages`,
  'automatic-updates': $localize`:@@update-manager-actionAutomatic:Automatic updates`,
  reboot: $localize`:@@update-manager-actionReboot:Reboot`,
  'install-tooling': $localize`:@@update-manager-actionInstallTooling:Install tooling`,
  'uninstall-tooling': $localize`:@@update-manager-actionUninstallTooling:Remove tooling`,
};
const STATUS_LABELS: Record<UpdateManagerRunStatus, string> = {
  running: $localize`:@@update-manager-statusRunning:Running`,
  completed: $localize`:@@update-manager-statusCompleted:Completed`,
  failed: $localize`:@@update-manager-statusFailed:Failed`,
};
const SCOPE_LABELS: Record<string, string> = {
  all: $localize`:@@update-manager-scopeAll:all updates`,
  security: $localize`:@@update-manager-scopeSecurity:security updates`,
  packages: $localize`:@@update-manager-scopePackages:selected packages`,
};

export const UPDATE_MANAGER_AUTOMATIC_LABELS: Record<UpdateManagerAutomaticMode, string> = {
  off: $localize`:@@update-manager-automaticOff:Off`,
  security: $localize`:@@update-manager-automaticSecurity:Security updates`,
  all: $localize`:@@update-manager-automaticAll:All updates`,
};

export const UPDATE_MANAGER_INITIATOR_LABELS: Record<UpdateManagerRun['initiator'], string> = {
  customer: $localize`:@@update-manager-initiatorCustomer:Customer`,
  admin: $localize`:@@update-manager-initiatorAdmin:Administrator`,
  system: $localize`:@@update-manager-initiatorSystem:Decabill`,
};

export function runTitle(run: Pick<UpdateManagerRun, 'action' | 'option'>): string {
  const action = ACTION_LABELS[run.action];

  return run.action === 'upgrade' && run.option ? `${action} (${SCOPE_LABELS[run.option] ?? run.option})` : action;
}

export function runStateLabel({ status }: Pick<UpdateManagerRun, 'status'>): FpcTableState {
  const icon = status === 'running' ? 'arrow-repeat' : status === 'completed' ? 'check-circle-fill' : 'x-circle-fill';

  return { label: STATUS_LABELS[status], tone: runTone(status), icon };
}

/** Option of a task: the chosen updates, or the mode of the automatic updates. */
export function runOptionLabel({ option }: Pick<UpdateManagerRun, 'option'>): string | null {
  if (!option) return null;

  return SCOPE_LABELS[option] ?? UPDATE_MANAGER_AUTOMATIC_LABELS[option as UpdateManagerAutomaticMode] ?? option;
}

export function historyChangesLabel(entry: UpdateManagerHistoryEntry): string {
  const parts: string[] = [];

  if (entry.installed > 0)
    parts.push($localize`:@@update-manager-changesInstalled:${entry.installed}:count: installed`);

  if (entry.upgraded > 0) parts.push($localize`:@@update-manager-changesUpgraded:${entry.upgraded}:count: upgraded`);

  if (entry.removed > 0) parts.push($localize`:@@update-manager-changesRemoved:${entry.removed}:count: removed`);

  return parts.join(', ') || entry.actions || '';
}

export function rebootConfirmation(run: () => void): UpdateManagerConfirmation {
  return {
    title: UPDATE_MANAGER_LABELS.reboot,
    message: $localize`:@@update-manager-confirmReboot:The server restarts in 15 seconds and is unavailable for a short time.`,
    confirmLabel: UPDATE_MANAGER_LABELS.reboot,
    danger: true,
    run,
  };
}
