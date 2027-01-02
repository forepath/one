import { ALERT_SETTING_LABELS } from './alert-manager-settings.labels';

describe('ALERT_SETTING_LABELS', () => {
  it('has a title and a description for every setting', () => {
    for (const [key, label] of Object.entries(ALERT_SETTING_LABELS)) {
      expect(key).toMatch(/^BILLING_ALERTS_/);
      expect(label.title && label.description).toBeTruthy();
    }
  });
});
