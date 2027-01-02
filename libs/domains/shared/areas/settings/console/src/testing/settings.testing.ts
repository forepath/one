import type { SettingsOverviewResponse, SettingStateView } from '@forepath/settings-api';

/** A setting with a value from the environment that nobody has changed. */
export const createTestSetting = (change: Partial<SettingStateView> = {}): SettingStateView => ({
  key: 'SMTP_HOST',
  category: 'email',
  type: 'string',
  scope: 'tenant',
  sensitive: false,
  restartRequired: false,
  value: null,
  hasOverride: false,
  inheritedValue: 'mailhog',
  hasInheritedValue: true,
  inheritedSource: 'environment',
  effectiveSource: 'environment',
  version: '0',
  ...change,
});

/** As an administrator of the operator sees it. */
export const createTestOverview = (change: Partial<SettingsOverviewResponse> = {}): SettingsOverviewResponse => ({
  level: 'global',
  tenantId: null,
  homeTenantId: 'default',
  canManageGlobal: true,
  viewableTenants: ['default', 'acme'],
  categories: ['email', 'empty'],
  settings: [
    createTestSetting(),
    createTestSetting({ key: 'SMTP_PASSWORD', type: 'secret', sensitive: true, inheritedValue: null }),
    createTestSetting({
      key: 'SMTP_PORT',
      type: 'integer',
      value: '2525',
      hasOverride: true,
      effectiveSource: 'global',
      version: 'v1',
    }),
  ],
  ...change,
});

/** jsdom has no `matchMedia`, which the modals ask. */
export function provideMatchMedia(): void {
  window.matchMedia ??= (media) =>
    ({
      matches: false,
      media,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as MediaQueryList;
}
