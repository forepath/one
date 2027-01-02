import type { SettingsNotices } from '@forepath/settings';
import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend';

import { BillingSettingsNotices } from './billing-settings.notices';

describe('BillingSettingsNotices', () => {
  const sent: unknown[] = [];
  const notices = new BillingSettingsNotices({
    publish: (type, data) => void sent.push([getTenantIdOrDefault(), type, data]),
    resolve: async () => undefined,
  });
  const setting = { key: 'SMTP_PASSWORD', sensitive: true, value: 'hidden' } as unknown as Parameters<
    SettingsNotices['settingUpdated']
  >[0];

  it('publishes the setting in the tenant that it belongs to, without its value', () => {
    runWithTenantId('default', () => {
      notices.settingUpdated(setting, { level: 'tenant', tenantId: 'acme' });
      notices.settingReset(setting, { level: 'global', tenantId: undefined });
    });

    expect(sent).toEqual([
      ['acme', 'setting.updated', { tenantId: 'acme', key: 'SMTP_PASSWORD', level: 'tenant', isSecret: true }],
      ['default', 'setting.deleted', { tenantId: null, key: 'SMTP_PASSWORD', level: 'global', isSecret: true }],
    ]);
  });
});
