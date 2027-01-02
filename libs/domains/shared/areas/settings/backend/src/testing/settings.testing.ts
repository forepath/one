import type { SettingGuard, SettingOverride } from '@forepath/settings-api';
import type { Registrations } from '@forepath/shared/backend/util-contributors';
import type { LiveDefinition, LiveService } from '@forepath/shared/backend/util-live';
import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';
import { ForbiddenException } from '@nestjs/common';

import type { SettingsOverridesRepository } from '../repositories/settings-overrides.repository';
import { SettingsService } from '../services/settings.service';
import type { SettingsNotices, SettingsPermissions } from '../types/settings-area.types';

export const TEST_SETTINGS: readonly SettingDefinition[] = [
  { key: 'TEST_LOGO', category: 'documents', type: 'string', scope: 'tenant' },
  { key: 'TEST_PASSWORD', category: 'documents', type: 'secret', scope: 'tenant' },
  { key: 'TEST_INTERVAL', category: 'jobs', type: 'integer', scope: 'global', min: 10 },
];

/** Keeps the values like the table, in the order in which they were saved. */
export class FakeOverrides {
  rows: SettingOverride[] = [];

  async listAll(): Promise<SettingOverride[]> {
    return [...this.rows];
  }

  async upsert(override: SettingOverride): Promise<void> {
    await this.remove(override.scopeKey, override.settingKey);
    this.rows.push(override);
  }

  async remove(scopeKey: string, settingKey: string): Promise<boolean> {
    const before = this.rows.length;

    this.rows = this.rows.filter((row) => row.scopeKey !== scopeKey || row.settingKey !== settingKey);

    return this.rows.length < before;
  }
}

/** The tenant `operator` may see everything, every other one only itself. */
export class FakePermissions implements SettingsPermissions {
  homeTenantId = 'operator';

  userIdOf(): string | null {
    return 'u1';
  }

  describeViewer(): ReturnType<SettingsPermissions['describeViewer']> {
    const canManageGlobal = this.homeTenantId === 'operator';

    return {
      homeTenantId: this.homeTenantId,
      canManageGlobal,
      viewableTenants: canManageGlobal ? ['operator', 'acme'] : [this.homeTenantId],
    };
  }

  resolveTarget(
    purpose: 'read' | 'change',
    { level, viewTenantId }: Parameters<SettingsPermissions['resolveTarget']>[1],
  ): ReturnType<SettingsPermissions['resolveTarget']> {
    const { canManageGlobal } = this.describeViewer();
    const wanted = level ?? (purpose === 'read' && canManageGlobal && !viewTenantId ? 'global' : 'tenant');

    if (!canManageGlobal && (wanted === 'global' || viewTenantId)) throw new ForbiddenException();

    return { level: wanted, tenantId: wanted === 'global' ? undefined : (viewTenantId ?? this.homeTenantId) };
  }

  canWatch(): boolean {
    return true;
  }

  liveScopesOf({ tenantId }: { tenantId: string | undefined }): readonly string[] {
    return tenantId ? [tenantId] : ['operator', 'acme'];
  }
}

interface SettingsTestBed {
  service: SettingsService;
  overrides: FakeOverrides;
  permissions: FakePermissions;
  changed: jest.Mock;
  notices: { [K in keyof SettingsNotices]: jest.Mock };
}

export function createSettingsTestBed(guards: readonly SettingGuard[] = []): SettingsTestBed {
  const overrides = new FakeOverrides();
  const permissions = new FakePermissions();
  const changed = jest.fn();
  const notices = { settingUpdated: jest.fn(), settingReset: jest.fn() };
  const service = new SettingsService(
    overrides as unknown as SettingsOverridesRepository,
    {
      set: { settings: [{ key: 'TEST_HEADER', category: 'documents', type: 'string', scope: 'tenant' }] },
      contributions: () => guards.map((value) => ({ value })),
    } as unknown as Registrations,
    { changed } as unknown as LiveService,
    {
      definitions: TEST_SETTINGS,
      listCategories: (definitions) => [...new Set(definitions.map(({ category }) => category))],
      order: ['TEST_HEADER', 'TEST_LOGO'],
    },
    permissions,
    notices,
    { area: 'settings' } as LiveDefinition,
  );

  return { service, overrides, permissions, changed, notices };
}
