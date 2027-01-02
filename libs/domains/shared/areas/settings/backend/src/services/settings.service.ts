import {
  SETTING_GUARD,
  type SettingChange,
  type SettingDeclaration,
  type SettingsApi,
  type SettingsOverviewResponse,
  type SettingStateView,
} from '@forepath/settings-api';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { type LiveDefinition, LiveService } from '@forepath/shared/backend/util-live';
import {
  GLOBAL_SETTINGS_SCOPE,
  SettingsOverridesManager,
  type SettingStateView as SettingState,
} from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable, NotFoundException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import {
  SETTINGS_CATALOG,
  SETTINGS_LIVE,
  SETTINGS_NOTICES,
  SETTINGS_PERMISSIONS,
} from '../constants/settings-area.tokens';
import type { SettingsTargetDto } from '../dto/settings-target.dto';
import { SettingsOverridesRepository } from '../repositories/settings-overrides.repository';
import type {
  SettingsCatalog,
  SettingsNotices,
  SettingsPermissions,
  SettingsTarget,
} from '../types/settings-area.types';
import { toSettingVersion } from '../utils/setting-override.utils';
import { sortSettings } from '../utils/settings-order.utils';

/** Values that administrators have set in the console. They win over the environment variables. */
@Injectable()
export class SettingsService implements SettingsApi, OnModuleInit, OnModuleDestroy {
  private readonly manager: SettingsOverridesManager;

  constructor(
    private readonly overrides: SettingsOverridesRepository,
    private readonly registrations: Registrations,
    private readonly live: LiveService,
    @Inject(SETTINGS_CATALOG) private readonly catalog: SettingsCatalog,
    @Inject(SETTINGS_PERMISSIONS) private readonly permissions: SettingsPermissions,
    @Inject(SETTINGS_NOTICES) private readonly notices: SettingsNotices,
    @Inject(SETTINGS_LIVE) private readonly liveDefinition: LiveDefinition,
  ) {
    this.manager = new SettingsOverridesManager(overrides, [...catalog.definitions, ...registrations.set.settings]);
  }

  async onModuleInit(): Promise<void> {
    await this.manager.start();
  }

  onModuleDestroy(): void {
    this.manager.stop();
  }

  async refresh(): Promise<void> {
    await this.manager.refresh();
  }

  async addDefinitions(definitions: readonly SettingDeclaration[]): Promise<string[]> {
    return await this.manager.addDefinitions(definitions);
  }

  async getOverview(wish: SettingsTargetDto = {}): Promise<SettingsOverviewResponse> {
    const viewer = this.permissions.describeViewer();
    const target = this.permissions.resolveTarget('read', wish);
    const states = await this.manager.list(target.level, target.tenantId, { revealInherited: viewer.canManageGlobal });

    return {
      level: target.level,
      tenantId: target.tenantId ?? null,
      ...viewer,
      categories: this.catalog.listCategories(this.manager.getDefinitions()),
      settings: await this.withVersions(sortSettings(states, this.catalog.order), target),
    };
  }

  /** The setting as the person who is changing it sees it. */
  async getSetting(key: string, wish: SettingsTargetDto = {}): Promise<SettingStateView> {
    const target = this.permissions.resolveTarget('change', wish);
    const states = await this.manager.list(target.level, target.tenantId, this.visibility());
    const state = states.find((candidate) => candidate.key === key);

    if (!state) throw new NotFoundException(`Unknown setting: ${key}`);

    return await this.withVersion(state, target);
  }

  async upsert(
    key: string,
    value: string,
    wish: SettingsTargetDto = {},
    userId: string | null = null,
  ): Promise<SettingStateView> {
    const target = this.permissions.resolveTarget('change', wish);

    await this.assertChange({ key, ...target, value });

    const state = await this.manager.upsert(target.level, key, value, target.tenantId, userId, this.visibility());
    const setting = await this.withVersion(state, target);

    this.notices.settingUpdated(setting, target, userId);
    this.notifyConsoles(key, target);

    return setting;
  }

  /** Removes the own value of the level, so that the next one applies again. */
  async reset(key: string, wish: SettingsTargetDto = {}, userId: string | null = null): Promise<SettingStateView> {
    const target = this.permissions.resolveTarget('change', wish);

    await this.assertChange({ key, ...target, value: null });

    const state = await this.manager.reset(target.level, key, target.tenantId, this.visibility());
    const setting = await this.withVersion(state, target);

    this.notices.settingReset(setting, target, userId);
    this.notifyConsoles(key, target);

    return setting;
  }

  /** Names a value, so that two people cannot change it at the same time. */
  getLockKey(key: string, wish: SettingsTargetDto = {}): string {
    return `setting:${this.scopeKeyOf(this.permissions.resolveTarget('change', wish))}:${key}`;
  }

  async getVersion(key: string, wish: SettingsTargetDto = {}): Promise<string> {
    const target = this.permissions.resolveTarget('change', wish);

    return toSettingVersion(await this.overrides.listAll(), this.scopeKeyOf(target), key);
  }

  private async assertChange(change: SettingChange): Promise<void> {
    for (const { value: guard } of this.registrations.contributions(SETTING_GUARD)) {
      if (guard.keys.has(change.key)) await guard.assertChange(change);
    }
  }

  private async withVersion(state: SettingState, target: SettingsTarget): Promise<SettingStateView> {
    const [setting] = await this.withVersions([state], target);

    return setting;
  }

  private async withVersions(states: readonly SettingState[], target: SettingsTarget): Promise<SettingStateView[]> {
    const overrides = await this.overrides.listAll();
    const scopeKey = this.scopeKeyOf(target);

    return states.map((state) => ({ ...state, version: toSettingVersion(overrides, scopeKey, state.key) }));
  }

  /** The values of the whole installation are only for those who may change them. */
  private visibility(): { revealInherited: boolean } {
    return { revealInherited: this.permissions.describeViewer().canManageGlobal };
  }

  private scopeKeyOf({ tenantId }: SettingsTarget): string {
    return tenantId ?? GLOBAL_SETTINGS_SCOPE;
  }

  private notifyConsoles(key: string, target: SettingsTarget): void {
    for (const scope of this.permissions.liveScopesOf(target)) {
      this.live.changed(this.liveDefinition, { id: key, action: 'updated' }, scope);
    }
  }
}
