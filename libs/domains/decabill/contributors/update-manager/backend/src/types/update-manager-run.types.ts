import type {
  UpdateManagerAutomaticMode,
  UpdateManagerPackageManager,
  UpdateManagerRunAction,
  UpdateManagerUpgradeScope,
} from '../constants/update-manager.constants';
import type { UpdateManagerRunEntity } from '../entities/update-manager-run.entity';

/** What each package manager supports (the console hides the rest; the API refuses it). */
export interface UpdateManagerCapabilities {
  upgrade: boolean;
  securityUpgrade: boolean;
  install: boolean;
  remove: boolean;
  hold: boolean;
}

/** Packages that must stay on the server. */
export interface UpdateManagerProtectedPackages {
  names: readonly string[];
  prefixes: readonly string[];
}

/** What somebody, or Decabill itself, wants to have done. */
export interface UpdateManagerRunRequest {
  action: Exclude<UpdateManagerRunAction, 'reboot'>;
  manager?: UpdateManagerPackageManager | null;
  packages?: string[];
  scope?: UpdateManagerUpgradeScope;
  mode?: UpdateManagerAutomaticMode;
}

/** Who starts a task, and how long a server may take to answer. */
export interface UpdateManagerRunStart {
  actorUserId: string | null;
  asAdmin: boolean;
  waitForSshMs: number;
}

/** Fields of a new task. */
export type UpdateManagerRunInput = Pick<
  UpdateManagerRunEntity,
  'subscriptionId' | 'subscriptionItemId' | 'action' | 'manager' | 'packages' | 'option' | 'actorUserId' | 'asAdmin'
>;

export interface UpdateManagerRunResult {
  status: 'completed' | 'failed';
  exitCode: number | null;
}

export interface UpdateManagerRunSpec {
  action: Exclude<UpdateManagerRunAction, 'reboot'>;
  /** Package manager of package actions; `refresh` without one refreshes every detected manager. */
  manager?: UpdateManagerPackageManager | null;
  /** Validated package names (see `assertPackageNames`). */
  packages?: readonly string[];
  scope?: UpdateManagerUpgradeScope;
  mode?: UpdateManagerAutomaticMode;
  /**
   * `install`, `upgrade` and `remove`: names / prefixes that must not be removed, neither named nor as a dependency or
   * conflict (apt dry run checked before the real run).
   */
  protectedPackages?: UpdateManagerProtectedPackages;
  /** `install-tooling`: automatic-updates mode applied when Decabill never set one on this host. */
  defaultAutomaticMode?: UpdateManagerAutomaticMode;
}
