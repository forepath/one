import type { SettingsLevel, SettingsOverviewResponse, SettingStateView } from '@forepath/settings-api';
import type { LiveViewer } from '@forepath/shared/backend/util-live';
import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';
import type { ModuleMetadata, Type } from '@nestjs/common';
import type { Request } from 'express';

export interface SettingsTarget {
  level: SettingsLevel;
  /** Only at the level of one tenant. */
  tenantId: string | undefined;
}

/** Who may see and change what. The rights of the product are on the routes already. */
export interface SettingsPermissions {
  /** Id of whoever changes something. Throws if the person may not use the settings. */
  userIdOf(request: Request): string | null;
  /** Who asks, and what the person can choose from. */
  describeViewer(): Pick<SettingsOverviewResponse, 'homeTenantId' | 'canManageGlobal' | 'viewableTenants'>;
  /** Throws if the person may not see or change the target. Without a level, the product decides. */
  resolveTarget(
    purpose: 'read' | 'change',
    wish: { level?: SettingsLevel | undefined; viewTenantId?: string | undefined },
  ): SettingsTarget;
  /** The same rule for the live connection. */
  canWatch(viewer: LiveViewer): boolean;
  /** Everybody whose console shows the target or inherits from it. */
  liveScopesOf(target: SettingsTarget): readonly string[];
}

/** Tells others about a change, never with the value. */
export interface SettingsNotices {
  settingUpdated(setting: SettingStateView, target: SettingsTarget, userId: string | null): void;
  settingReset(setting: SettingStateView, target: SettingsTarget, userId: string | null): void;
}

/** The table of the product. Without tenants it has no column for them. */
export interface SettingsTable {
  entity: Type<object>;
  hasTenants: boolean;
}

export interface SettingsCatalog {
  /** Settings of the product itself. Those of areas and contributors follow. */
  definitions: readonly SettingDefinition[];
  /** All categories in the order of the page, with those that only exist because of `definitions`. */
  listCategories(definitions: readonly SettingDefinition[]): string[];
  /** Order of settings that several areas share in one category. Others keep the order in which they are declared. */
  order?: readonly string[];
}

export interface SettingsAreaOptions {
  controllerPath: string;
  /** Who may call the routes, as on every other controller of the product. */
  decorators: readonly ClassDecorator[];
  /** Permission of access tokens for live updates, the same as on the routes. */
  scope: string;
  catalog: SettingsCatalog;
  table: SettingsTable;
  permissions: Type<SettingsPermissions>;
  notices: Type<SettingsNotices>;
  /** Modules with what `permissions` and `notices` inject. */
  imports?: NonNullable<ModuleMetadata['imports']>;
}
