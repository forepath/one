import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

import {
  UPDATE_MANAGER_AUTOMATIC_MODES,
  UPDATE_MANAGER_MAX_PACKAGES,
  UPDATE_MANAGER_PACKAGE_MANAGERS,
  UPDATE_MANAGER_UPGRADE_SCOPES,
  type UpdateManagerAutomaticMode,
  type UpdateManagerPackageManager,
  type UpdateManagerRunAction,
  type UpdateManagerRunStatus,
  type UpdateManagerUnsupportedManager,
  type UpdateManagerUpgradeScope,
} from '../constants/update-manager.constants';
import type { UpdateManagerHistoryEntry, UpdateManagerPendingUpdate } from '../utils/update-manager-host.utils';
import type { UpdateManagerCapabilities } from '../utils/update-manager-run.utils';

/** Coarse shape of a package name; the service checks it again against the manager's own format. */
const PACKAGE_NAME_SHAPE = /^[A-Za-z0-9][A-Za-z0-9@+._-]{0,254}$/;

export class UpdateManagerRefreshDto {
  /** Omitted: every detected package manager. */
  @IsOptional()
  @IsIn(UPDATE_MANAGER_PACKAGE_MANAGERS)
  manager?: UpdateManagerPackageManager;
}

export class UpdateManagerUpgradeDto {
  @IsIn(UPDATE_MANAGER_PACKAGE_MANAGERS)
  manager!: UpdateManagerPackageManager;

  @IsIn(UPDATE_MANAGER_UPGRADE_SCOPES)
  scope!: UpdateManagerUpgradeScope;

  /** `scope: packages` only. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(UPDATE_MANAGER_MAX_PACKAGES)
  @IsString({ each: true })
  @Matches(PACKAGE_NAME_SHAPE, { each: true })
  packages?: string[];
}

export class UpdateManagerPackagesDto {
  @IsIn(UPDATE_MANAGER_PACKAGE_MANAGERS)
  manager!: UpdateManagerPackageManager;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(UPDATE_MANAGER_MAX_PACKAGES)
  @IsString({ each: true })
  @Matches(PACKAGE_NAME_SHAPE, { each: true })
  packages!: string[];
}

export class UpdateManagerHoldDto extends UpdateManagerPackagesDto {
  /** true: hold (no updates), false: release. */
  @IsBoolean()
  hold!: boolean;
}

export class UpdateManagerAutomaticUpdatesDto {
  @IsIn(UPDATE_MANAGER_AUTOMATIC_MODES)
  mode!: UpdateManagerAutomaticMode;
}

/** Reboot needs an explicit confirmation in the request (no accidental restarts from a bare POST). */
export class UpdateManagerRebootDto {
  @Equals(true)
  confirm!: boolean;
}

export interface UpdateManagerManagerDto {
  manager: UpdateManagerPackageManager;
  capabilities: UpdateManagerCapabilities;
  pendingCount: number;
  securityCount: number;
  updates: UpdateManagerPendingUpdate[];
  held: string[];
  /** Brew only: Linux user owning the Homebrew prefix. */
  owner: string | null;
  /** The listing failed (e.g. no metadata cache yet): refresh first. */
  listingFailed: boolean;
  /** More updates or held packages than listed. */
  truncated: boolean;
}

export interface UpdateManagerRunDto {
  id: string;
  action: UpdateManagerRunAction;
  manager: UpdateManagerPackageManager | null;
  packages: string[];
  /** Upgrade scope or automatic-updates mode. */
  option: string | null;
  status: UpdateManagerRunStatus;
  exitCode: number | null;
  /** `customer`, `admin` or `system` (activation, deactivation). */
  initiator: 'customer' | 'admin' | 'system';
  startedAt: string;
  finishedAt: string | null;
}

export interface UpdateManagerRunDetailDto extends UpdateManagerRunDto {
  /** Last part of the run output (live while running). */
  logTail: string;
}

export interface UpdateManagerOverviewDto {
  collectedAt: string;
  os: { id: string | null; versionId: string | null; prettyName: string | null };
  tooling: { installed: boolean; installing: boolean };
  /** apt or dnf (automatic updates, reboot detection); null when neither was found. */
  systemManager: 'apt' | 'dnf' | null;
  managers: UpdateManagerManagerDto[];
  unsupportedManagers: UpdateManagerUnsupportedManager[];
  reboot: { required: boolean; packages: string[] };
  /** null: the tooling for automatic updates is missing. */
  automaticUpdates: UpdateManagerAutomaticMode | null;
  activeRun: UpdateManagerRunDto | null;
}

export interface UpdateManagerRunsResponseDto {
  runs: UpdateManagerRunDto[];
}

export interface UpdateManagerHistoryResponseDto {
  entries: UpdateManagerHistoryEntry[];
  collectedAt: string;
}

export interface UpdateManagerRebootResponseDto {
  scheduledAt: string;
}
