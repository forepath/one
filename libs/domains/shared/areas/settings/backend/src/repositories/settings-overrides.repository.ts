import type { SettingOverride, SettingsStoreApi } from '@forepath/settings-api';
import { GLOBAL_SETTINGS_SCOPE } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource, type Repository } from 'typeorm';

import { SETTINGS_TABLE } from '../constants/settings-area.tokens';
import type { SettingsTable } from '../types/settings-area.types';
import { toSettingOverride } from '../utils/setting-override.utils';

interface Row {
  scopeKey?: string;
  settingKey: string;
  value: string;
  updatedByUserId: string | null;
}

/** The saved values of all tenants. Who may see which is decided before. */
@Injectable()
export class SettingsOverridesRepository implements SettingsStoreApi {
  private readonly rows: Repository<Row>;

  constructor(
    dataSource: DataSource,
    @Inject(SETTINGS_TABLE) private readonly table: SettingsTable,
  ) {
    this.rows = dataSource.getRepository(table.entity) as unknown as Repository<Row>;
  }

  async listAll(): Promise<SettingOverride[]> {
    return (await this.rows.find()).map(toSettingOverride);
  }

  async upsert({ scopeKey, settingKey, value }: SettingOverride, updatedByUserId?: string | null): Promise<void> {
    if (!this.table.hasTenants && scopeKey !== GLOBAL_SETTINGS_SCOPE) {
      throw new Error('There are only settings for the whole installation');
    }

    await this.rows.upsert(
      { ...this.scope(scopeKey), settingKey, value, updatedByUserId: updatedByUserId ?? null },
      { conflictPaths: this.table.hasTenants ? ['scopeKey', 'settingKey'] : ['settingKey'] },
    );
  }

  async remove(scopeKey: string, settingKey: string): Promise<boolean> {
    if (!this.table.hasTenants && scopeKey !== GLOBAL_SETTINGS_SCOPE) return false;

    const { affected } = await this.rows.delete({ ...this.scope(scopeKey), settingKey });

    return (affected ?? 0) > 0;
  }

  private scope(scopeKey: string): Pick<Row, 'scopeKey'> {
    return this.table.hasTenants ? { scopeKey } : {};
  }
}
