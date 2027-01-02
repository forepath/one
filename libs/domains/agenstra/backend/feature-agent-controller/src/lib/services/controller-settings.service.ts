import { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import {
  SettingsOverridesManager,
  SettingsOverviewResponse,
  SettingStateView,
} from '@forepath/shared/backend/util-settings-overrides';
import { Injectable, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';

import {
  CATEGORY_AFTER_CONTRIBUTORS,
  CONTROLLER_SETTINGS,
  CONTROLLER_SETTINGS_CATEGORIES,
} from '../constants/controller-settings.catalog';
import { AgenstraNotificationPublisher } from '../notifications/agenstra-notification.publisher';
import { ControllerSettingsOverridesRepository } from '../repositories/controller-settings-overrides.repository';

/**
 * Console overrides of controller settings: override (database) → environment variable.
 * Overrides apply to `process.env` reads of this process; other processes pick them up on their next refresh.
 */
@Injectable()
export class ControllerSettingsService implements OnModuleInit, OnModuleDestroy {
  private readonly manager: SettingsOverridesManager;

  constructor(
    repository: ControllerSettingsOverridesRepository,
    @Optional() private readonly notificationPublisher?: AgenstraNotificationPublisher,
    @Optional() private readonly registrations?: RegistrationSet,
  ) {
    this.manager = new SettingsOverridesManager(repository, [
      ...CONTROLLER_SETTINGS,
      ...(registrations?.settings ?? []),
    ]);
  }

  async onModuleInit(): Promise<void> {
    await this.manager.start();
  }

  onModuleDestroy(): void {
    this.manager.stop();
  }

  async getOverview(): Promise<SettingsOverviewResponse> {
    return {
      level: 'global',
      tenantId: null,
      homeTenantId: null,
      canManageGlobal: true,
      viewableTenants: [],
      categories: this.listCategories(),
      settings: await this.manager.list('global'),
    };
  }

  async upsert(settingKey: string, value: unknown, updatedByUserId?: string | null): Promise<SettingStateView> {
    const view = await this.manager.upsert('global', settingKey, value, undefined, updatedByUserId);

    this.publishSettingChanged('setting.updated', view, updatedByUserId);

    return view;
  }

  async reset(settingKey: string, updatedByUserId?: string | null): Promise<SettingStateView> {
    const view = await this.manager.reset('global', settingKey);

    this.publishSettingChanged('setting.deleted', view, updatedByUserId);

    return view;
  }

  private listCategories(): string[] {
    const own: readonly string[] = CONTROLLER_SETTINGS_CATEGORIES;
    const added = new Set((this.registrations?.settings ?? []).map(({ category }) => category));
    const position = own.indexOf(CATEGORY_AFTER_CONTRIBUTORS);

    return [...own.slice(0, position), ...[...added].filter((name) => !own.includes(name)), ...own.slice(position)];
  }

  /** Key and metadata only: setting values (incl. secrets) are never published. */
  private publishSettingChanged(
    type: 'setting.updated' | 'setting.deleted',
    view: SettingStateView,
    updatedByUserId?: string | null,
  ): void {
    this.notificationPublisher?.publishSetting(type, {
      key: view.key,
      category: view.category,
      layer: 'instance',
      isSecret: view.sensitive,
      updatedByUserId: updatedByUserId ?? null,
    });
  }
}
