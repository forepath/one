import { withContributorSettingLabels } from '../contributors/contributor-ui.registry';

import { BILLING_SETTINGS_LABELS, billingSettingsCategoryFallback } from './billing-settings-labels';

describe('BILLING_SETTINGS_LABELS', () => {
  it('labels each add-on module category by its display name under the Add-ons section', () => {
    expect(
      billingSettingsCategoryFallback('addons_network-manager', [{ group: 'Network Manager' }, { group: 'Other' }]),
    ).toEqual({ icon: 'puzzle', section: 'Add-ons', label: 'Network Manager', hideGroupHeadings: true });
    expect(billingSettingsCategoryFallback('addons_custom-plugin', [{}])?.label).toBe('custom-plugin');
  });

  it('leaves other unknown categories to the default', () => {
    expect(billingSettingsCategoryFallback('providers_unknown', [{ group: 'X' }])).toBeUndefined();
  });

  it('no longer declares the shared add-on provider category and keeps the fallback with contributor labels', () => {
    expect(BILLING_SETTINGS_LABELS.categories['providers_addon']).toBeUndefined();
    expect(withContributorSettingLabels(BILLING_SETTINGS_LABELS, []).categoryFallback).toBe(
      billingSettingsCategoryFallback,
    );
  });
});
