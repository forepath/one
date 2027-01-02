/** Package managers the Update Manager manages. */
export type UpdateManagerPackageManager = 'apt' | 'dnf' | 'snap' | 'flatpak' | 'brew';

/** Detected but not managed (listed read-only). */
export type UpdateManagerUnsupportedManager = 'zypper' | 'pacman' | 'apk';

export type UpdateManagerAutomaticMode = 'off' | 'security' | 'all';

export type UpdateManagerUpgradeScope = 'all' | 'security' | 'packages';

export type UpdateManagerRunAction =
  | 'refresh'
  | 'upgrade'
  | 'install'
  | 'remove'
  | 'hold'
  | 'unhold'
  | 'automatic-updates'
  | 'reboot'
  | 'install-tooling'
  | 'uninstall-tooling';

export type UpdateManagerRunStatus = 'running' | 'completed' | 'failed';

export interface UpdateManagerCapabilities {
  upgrade: boolean;
  securityUpgrade: boolean;
  install: boolean;
  remove: boolean;
  hold: boolean;
}

export interface UpdateManagerPendingUpdate {
  name: string;
  currentVersion: string | null;
  newVersion: string | null;
  source: string | null;
  security: boolean;
  held: boolean;
}

export interface UpdateManagerManager {
  manager: UpdateManagerPackageManager;
  capabilities: UpdateManagerCapabilities;
  pendingCount: number;
  securityCount: number;
  updates: UpdateManagerPendingUpdate[];
  held: string[];
  owner: string | null;
  listingFailed: boolean;
  truncated: boolean;
}

export interface UpdateManagerRun {
  id: string;
  action: UpdateManagerRunAction;
  manager: UpdateManagerPackageManager | null;
  packages: string[];
  option: string | null;
  status: UpdateManagerRunStatus;
  exitCode: number | null;
  initiator: 'customer' | 'admin' | 'system';
  startedAt: string;
  finishedAt: string | null;
}

export interface UpdateManagerRunDetail extends UpdateManagerRun {
  logTail: string;
}

export interface UpdateManagerOverview {
  collectedAt: string;
  os: { id: string | null; versionId: string | null; prettyName: string | null };
  tooling: { installed: boolean; installing: boolean };
  systemManager: 'apt' | 'dnf' | null;
  managers: UpdateManagerManager[];
  unsupportedManagers: UpdateManagerUnsupportedManager[];
  reboot: { required: boolean; packages: string[] };
  automaticUpdates: UpdateManagerAutomaticMode | null;
  activeRun: UpdateManagerRun | null;
}

export interface UpdateManagerHistoryEntry {
  id: string;
  startedAt: string | null;
  command: string | null;
  installed: number;
  upgraded: number;
  removed: number;
  actions: string | null;
}

export interface UpdateManagerHistoryResponse {
  entries: UpdateManagerHistoryEntry[];
  collectedAt: string;
}

/** What the list on the left opens: a package manager, an unsupported one, or an update task. */
export type UpdateManagerSelection =
  | { type: 'manager'; id: UpdateManagerPackageManager }
  | { type: 'unsupported'; id: UpdateManagerUnsupportedManager }
  | { type: 'run'; id: string };

/** A task the console starts on the host (one detached run; reboot is scheduled directly). */
export type UpdateManagerTaskRequest =
  | { kind: 'refresh'; manager?: UpdateManagerPackageManager }
  | {
      kind: 'upgrade';
      manager: UpdateManagerPackageManager;
      scope: UpdateManagerUpgradeScope;
      packages?: string[];
    }
  | { kind: 'install' | 'remove'; manager: UpdateManagerPackageManager; packages: string[] }
  | { kind: 'hold'; manager: UpdateManagerPackageManager; packages: string[]; hold: boolean }
  | { kind: 'automatic-updates'; mode: UpdateManagerAutomaticMode }
  // The tooling is only removed when the add-on leaves the service (never while it is active).
  | { kind: 'install-tooling' };
