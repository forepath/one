import { withContributorSettingLabels } from '../contributors/contributor-ui.registry';

import { BILLING_SETTINGS_LABELS, billingSettingsCategoryFallback } from './billing-settings-labels';

describe('BILLING_SETTINGS_LABELS', () => {
  it('labels each add-on module category by its display name under the Add-ons section', () => {
    expect(
      billingSettingsCategoryFallback('addons_network-manager', [{ group: 'Network' }, { group: 'Other' }]),
    ).toEqual({ icon: 'puzzle', section: 'Add-ons', label: 'Network', hideGroupHeadings: true });
    expect(billingSettingsCategoryFallback('addons_custom-plugin', [{}])?.label).toBe('custom-plugin');
  });

  it('leaves other unknown categories to the default', () => {
    expect(billingSettingsCategoryFallback('providers_unknown', [{ group: 'X' }])).toBeUndefined();
  });

  it('no longer declares the shared add-on provider category and keeps the fallback with contributor labels', () => {
    expect(BILLING_SETTINGS_LABELS.categories['providers_addon']).toBeUndefined();
    const labels = withContributorSettingLabels(BILLING_SETTINGS_LABELS, [
      { notificationSources: () => ({ 'network-manager': 'Netzwerk' }) },
    ]);

    // Localized name of the module when it has one, otherwise the backend's display name.
    expect(labels.categoryFallback?.('addons_network-manager', [{ group: 'Network' }])?.label).toBe('Netzwerk');
    expect(labels.categoryFallback?.('addons_custom', [{ group: 'Custom' }])?.label).toBe('Custom');
    expect(labels.categoryFallback?.('providers_unknown', [])).toBeUndefined();
  });
});
