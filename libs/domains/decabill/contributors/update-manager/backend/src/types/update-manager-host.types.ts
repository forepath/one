import type {
  UpdateManagerAutomaticMode,
  UpdateManagerPackageManager,
  UpdateManagerUnsupportedManager,
} from '../constants/update-manager.constants';

export interface UpdateManagerPendingUpdate {
  name: string;
  currentVersion: string | null;
  newVersion: string | null;
  /** Repository, channel or remote the update comes from. */
  source: string | null;
  security: boolean;
  held: boolean;
}

export interface UpdateManagerManagerProbe {
  manager: UpdateManagerPackageManager;
  updates: UpdateManagerPendingUpdate[];
  held: string[];
  /** Installed snaps (protection of the base snaps); empty for the other managers. */
  installed?: string[];
  /** Brew only: the Linux user owning the prefix. */
  owner?: string | null;
  /** The listing failed (e.g. no metadata cache yet): the console suggests a refresh. */
  listingFailed: boolean;
  truncated: boolean;
}

export interface UpdateManagerHostProbe {
  os: { id: string | null; versionId: string | null; prettyName: string | null };
  toolingInstalled: boolean;
  managers: UpdateManagerManagerProbe[];
  unsupportedManagers: UpdateManagerUnsupportedManager[];
  reboot: { required: boolean; packages: string[] };
  automaticUpdates: UpdateManagerAutomaticMode | null;
}

export interface UpdateManagerHistoryEntry {
  id: string;
  startedAt: string | null;
  command: string | null;
  /** Counted packages per change kind. */
  installed: number;
  upgraded: number;
  removed: number;
  /** dnf: action summary as printed (e.g. "Install", "Upgrade"). */
  actions: string | null;
}

export interface UpdateManagerHostExecOptions {
  timeoutMs: number;
  purpose?: string;
  /** SSH fallback only: wait this long for sshd (fresh servers, reboots). */
  waitForSshMs?: number;
}
