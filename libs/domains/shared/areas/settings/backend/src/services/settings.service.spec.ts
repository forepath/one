import {
  GLOBAL_SETTINGS_SCOPE,
  resetSettingsOverridesRegistryForTests,
  resolveSettingValue,
} from '@forepath/shared/backend/util-settings-overrides';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';

import { createSettingsTestBed } from '../testing/settings.testing';

describe('SettingsService', () => {
  const assertChange = jest.fn();
  let bed: ReturnType<typeof createSettingsTestBed>;

  beforeEach(async () => {
    jest.clearAllMocks();
    resetSettingsOverridesRegistryForTests();
    bed = createSettingsTestBed([{ keys: new Set(['TEST_LOGO']), assertChange }]);
    await bed.service.onModuleInit();
  });

  afterEach(() => bed.service.onModuleDestroy());

  it('shows the settings of the product and of its areas, those that share a category in the wanted order', async () => {
    const overview = await bed.service.getOverview();

    expect(overview).toMatchObject({
      level: 'global',
      tenantId: null,
      homeTenantId: 'operator',
      canManageGlobal: true,
      viewableTenants: ['operator', 'acme'],
      categories: ['documents', 'jobs'],
    });
    expect(overview.settings.map(({ key, version }) => [key, version])).toEqual([
      ['TEST_HEADER', '0'],
      ['TEST_PASSWORD', '0'],
      ['TEST_INTERVAL', '0'],
      ['TEST_LOGO', '0'],
    ]);
  });

  it('adds settings that are only known after the start', async () => {
    const added = { key: 'TEST_ADDED', category: 'addons', type: 'string', scope: 'global' } as const;

    await expect(bed.service.addDefinitions([added, { ...added, key: 'TEST_LOGO' }])).resolves.toEqual(['TEST_ADDED']);
    expect((await bed.service.getOverview()).categories).toEqual(['documents', 'jobs', 'addons']);
  });

  it('saves, tells others without the value, and returns the version for the next change', async () => {
    const setting = await bed.service.upsert('TEST_LOGO', 'a', { viewTenantId: 'acme' }, 'u1');

    expect(setting).toMatchObject({ value: 'a', hasOverride: true });
    expect(setting.version).toBe(await bed.service.getVersion('TEST_LOGO', { viewTenantId: 'acme' }));
    expect(setting.version).not.toBe('0');
    expect(resolveSettingValue('TEST_LOGO', 'acme')).toBe('a');
    expect(bed.notices.settingUpdated).toHaveBeenCalledWith(setting, { level: 'tenant', tenantId: 'acme' }, 'u1');
    expect(bed.changed).toHaveBeenCalledWith({ area: 'settings' }, { id: 'TEST_LOGO', action: 'updated' }, 'acme');
  });

  it('removes the value of the level, so that the next one applies again', async () => {
    await bed.service.upsert('TEST_LOGO', 'all', { level: 'global' });
    await bed.service.upsert('TEST_LOGO', 'own', { viewTenantId: 'acme' });

    const setting = await bed.service.reset('TEST_LOGO', { viewTenantId: 'acme' });

    expect(setting).toMatchObject({ hasOverride: false, inheritedValue: 'all', version: '0' });
    expect(resolveSettingValue('TEST_LOGO', 'acme')).toBe('all');
    expect(bed.notices.settingReset).toHaveBeenCalledWith(setting, { level: 'tenant', tenantId: 'acme' }, null);
  });

  it('asks the guards before a change, and saves nothing if one refuses', async () => {
    assertChange.mockImplementationOnce(() => {
      throw new BadRequestException('not possible');
    });

    await expect(bed.service.upsert('TEST_LOGO', 'a', { level: 'global' })).rejects.toThrow('not possible');
    expect(bed.overrides.rows).toEqual([]);

    await bed.service.upsert('TEST_HEADER', 'a', { level: 'global' });
    expect(assertChange).toHaveBeenCalledTimes(1);

    await bed.service.reset('TEST_LOGO', { viewTenantId: 'acme' });
    expect(assertChange).toHaveBeenLastCalledWith({ key: 'TEST_LOGO', level: 'tenant', tenantId: 'acme', value: null });
  });

  it('only shows a tenant whether the installation has a value, and never a secret', async () => {
    bed.overrides.rows = [
      { scopeKey: GLOBAL_SETTINGS_SCOPE, settingKey: 'TEST_LOGO', value: 'of the operator' },
      { scopeKey: 'acme', settingKey: 'TEST_PASSWORD', value: 'secret of acme' },
    ];
    bed.permissions.homeTenantId = 'acme';

    const overview = await bed.service.getOverview();

    expect(JSON.stringify(overview)).not.toMatch(/of the operator|secret of acme/);
    expect(overview.settings.find(({ key }) => key === 'TEST_LOGO')).toMatchObject({
      inheritedValue: null,
      hasInheritedValue: true,
      inheritedSource: 'global',
    });
  });

  it('refuses other tenants in every way', async () => {
    bed.permissions.homeTenantId = 'acme';

    await expect(bed.service.getOverview({ viewTenantId: 'operator' })).rejects.toThrow(ForbiddenException);
    await expect(bed.service.upsert('TEST_LOGO', 'a', { level: 'global' })).rejects.toThrow(ForbiddenException);
    await expect(bed.service.reset('TEST_LOGO', { viewTenantId: 'operator' })).rejects.toThrow(ForbiddenException);
    await expect(bed.service.getVersion('TEST_LOGO', { level: 'global' })).rejects.toThrow(ForbiddenException);
    expect(() => bed.service.getLockKey('TEST_LOGO', { level: 'global' })).toThrow(ForbiddenException);
    expect(bed.overrides.rows).toEqual([]);
  });

  it('refuses a value for one tenant where there is only one for all', async () => {
    await expect(bed.service.upsert('TEST_INTERVAL', '20', { viewTenantId: 'acme' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('returns one setting as it is now', async () => {
    await bed.service.upsert('TEST_LOGO', 'a');

    await expect(bed.service.getSetting('TEST_LOGO')).resolves.toMatchObject({ key: 'TEST_LOGO', value: 'a' });
    await expect(bed.service.getSetting('UNKNOWN')).rejects.toThrow(NotFoundException);
  });

  it('reads values that another process has saved', async () => {
    bed.overrides.rows = [{ scopeKey: 'acme', settingKey: 'TEST_LOGO', value: 'new' }];
    await bed.service.refresh();

    expect(resolveSettingValue('TEST_LOGO', 'acme')).toBe('new');
  });

  it('locks the same value for everybody who changes it', () => {
    expect(bed.service.getLockKey('TEST_LOGO', { viewTenantId: 'acme' })).toBe('setting:acme:TEST_LOGO');
    expect(bed.service.getLockKey('TEST_LOGO', { level: 'global' })).toBe(`setting:${GLOBAL_SETTINGS_SCOPE}:TEST_LOGO`);
  });
});
