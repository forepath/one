import { localizedSettingKey } from './localized-setting.utils';

describe('localizedSettingKey', () => {
  it('adds the language', () => {
    expect(localizedSettingKey('BILLING_DEFAULT_DELIVERY_TERMS_TEXT', 'de')).toBe(
      'BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE',
    );
  });
});
