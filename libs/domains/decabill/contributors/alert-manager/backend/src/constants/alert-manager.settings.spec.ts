import { ALERT_SETTINGS } from './alert-manager.settings';

describe('ALERT_SETTINGS', () => {
  const { values, definitions } = ALERT_SETTINGS;

  afterEach(() => {
    delete process.env['BILLING_ALERTS_MAX_CHANNELS'];
    delete process.env['BILLING_ALERTS_MAX_PRESETS'];
  });

  it('has the known defaults', () => {
    expect({ ...values }).toEqual({
      maxChannels: 20,
      maxPresets: 20,
      maxRules: 50,
      messagesPerHour: 60,
      customerMessagesPerHour: 200,
      historyDays: 90,
      concurrency: 4,
      providerCalls: 30,
    });
  });

  it.each([
    ['', 20],
    ['abc', 20],
    ['0', 1],
    ['-3', 1],
    ['9999', 200],
    ['5', 5],
  ])('reads "%s" as %d', (value, expected) => {
    process.env['BILLING_ALERTS_MAX_CHANNELS'] = value;
    expect(values.maxChannels).toBe(expected);
  });

  it('allows to switch presets of customers off', () => {
    process.env['BILLING_ALERTS_MAX_PRESETS'] = '0';
    expect(values.maxPresets).toBe(0);
  });

  it('shows all settings on the page of the add-on, for each tenant', () => {
    expect(definitions).toHaveLength(8);

    for (const definition of definitions) {
      expect(definition).toMatchObject({ category: 'addons_alert-manager', group: 'Alerts', scope: 'tenant' });
      expect(definition.key).toMatch(/^BILLING_ALERTS_/);
    }

    expect(definitions[0]).toMatchObject({ type: 'integer', min: 1, max: 200, defaultValue: '20' });
  });
});
