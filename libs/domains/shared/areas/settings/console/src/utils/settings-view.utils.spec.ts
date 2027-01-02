import type { SettingsLabels } from '@forepath/shared/frontend/util-contributor-ui';

import { createTestOverview, createTestSetting } from '../testing/settings.testing';

import { toCategories, toLevelId, toLevelOptions } from './settings-view.utils';

describe('view of the settings', () => {
  const labels: SettingsLabels = {
    categories: { email: { label: 'Email', section: 'Communication' } },
    categoryFallback: (id, settings) =>
      id.startsWith('addons_')
        ? { label: settings[0]?.group ?? id, section: 'Add-ons', hideGroupHeadings: true }
        : undefined,
    settings: { SMTP_HOST: { title: 'SMTP host', description: 'Mail server' } },
  };

  it('only has categories with settings', () => {
    expect(toCategories(null, labels, '')).toEqual([]);
    expect(toCategories(createTestOverview(), labels, '')).toEqual([
      expect.objectContaining({ id: 'email', label: 'Email', section: 'Communication', icon: null, count: 3 }),
    ]);
  });

  it('names categories that the application does not know in advance', () => {
    const overview = createTestOverview({
      categories: ['addons_network', 'other'],
      settings: [
        createTestSetting({ key: 'NM_INTERVAL', category: 'addons_network', group: 'Network' }),
        createTestSetting({ key: 'OTHER', category: 'other', group: 'Other' }),
      ],
    });
    const [addon, other] = toCategories(overview, labels, '');

    expect(addon).toMatchObject({ label: 'Network', section: 'Add-ons', groups: [{ heading: null }] });
    expect(other).toMatchObject({ label: 'other', section: null, groups: [{ heading: 'Other' }] });
    expect(toCategories(overview, labels, 'nm_interval')).toEqual([addon]);
  });

  it('searches names, titles and descriptions', () => {
    const find = (search: string) =>
      toCategories(createTestOverview(), labels, search).flatMap(({ groups }) =>
        groups.flatMap(({ settings }) => settings.map(({ key }) => key)),
      );

    expect(find(' mail SERVER ')).toEqual(['SMTP_HOST']);
    expect(find('smtp_p')).toEqual(['SMTP_PASSWORD', 'SMTP_PORT']);
    expect(find('nothing')).toEqual([]);
  });

  it('keeps every group together, after the settings without one', () => {
    const settings = [
      { key: 'B1', group: 'B' },
      { key: 'U1' },
      { key: 'A1', group: 'A' },
      { key: 'B2', group: 'B' },
      { key: 'U2' },
    ].map((change) => createTestSetting(change));
    const [{ groups }] = toCategories(createTestOverview({ settings }), labels, '');

    expect(groups.map((group) => [group.heading, group.settings.map(({ key }) => key)])).toEqual([
      [null, ['U1', 'U2']],
      ['B', ['B1', 'B2']],
      ['A', ['A1']],
    ]);
  });

  it('offers the levels that the person may choose', () => {
    expect(toLevelOptions(createTestOverview()).map(({ id, description }) => [id, description])).toEqual([
      ['__global__', 'Applies to every tenant without its own value'],
      ['default', 'Your tenant'],
      ['acme', 'Tenant'],
    ]);
    expect(toLevelId(createTestOverview())).toBe('__global__');
    expect(toLevelId(createTestOverview({ level: 'tenant', tenantId: 'acme' }))).toBe('acme');
  });

  it('offers nothing where there is no choice', () => {
    const own = { homeTenantId: 'acme', canManageGlobal: false, viewableTenants: ['acme'] };

    expect(toLevelOptions(createTestOverview(own))).toEqual([]);
    expect(toLevelOptions(createTestOverview({ homeTenantId: null, viewableTenants: [] }))).toEqual([]);
  });
});
