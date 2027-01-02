import { createTestSetting } from '../testing/settings.testing';

import { toInheritedText, toOptionText, toValueText } from './setting-text.utils';

describe('texts of settings', () => {
  it.each([
    ['Default (Environment): mailhog', {}],
    [
      'Default (All tenants): configured',
      { sensitive: true, inheritedValue: null, inheritedSource: 'global' as const },
    ],
    [
      'Default (Default): not set',
      { sensitive: true, inheritedValue: null, hasInheritedValue: false, inheritedSource: 'default' as const },
    ],
    ['Default: 1025', { inheritedValue: null, hasInheritedValue: false, defaultValue: '1025' }],
    ['Default: not set', { inheritedValue: null, hasInheritedValue: false }],
    ['Default (Environment): image set', { type: 'image' as const, inheritedValue: 'data:image/png;base64,AA==' }],
    ['Default: no image', { type: 'image' as const, inheritedValue: null, hasInheritedValue: false }],
  ])('say what applies without an own value: %s', (text, change) => {
    expect(toInheritedText(createTestSetting(change))).toBe(text);
  });

  it('say that a tenant inherits a value without showing it', () => {
    expect(toInheritedText(createTestSetting({ inheritedValue: null, inheritedSource: 'global' }))).toBe(
      'Default (All tenants): configured',
    );
  });

  it('use the words for an option', () => {
    const label = { title: 'Currency', optionLabel: (option: string) => `${option} label` };

    expect(toOptionText('EUR', label)).toBe('EUR label');
    expect(toOptionText('EUR')).toBe('EUR');
    expect(toOptionText('', label)).toBe('(none)');
  });

  it('describe a value, but neither print a secret nor an image', () => {
    const secret = createTestSetting({ type: 'secret', sensitive: true, hasOverride: true });

    expect(toValueText(secret, 'hunter2')).toBe('A secret that is not shown');
    expect(toValueText(secret, null)).toBe('A secret that is not shown');
    expect(toValueText(createTestSetting({ type: 'image' }), 'data:image/png;base64,AA==')).toBe('Image');
    expect(toValueText(createTestSetting({ type: 'boolean' }), 'false')).toBe('Disabled');
    expect(toValueText(createTestSetting(), 'mail')).toBe('mail');
    expect(toValueText(createTestSetting(), '')).toBe('(none)');
    expect(toValueText(createTestSetting(), null)).toBe('Default (Environment): mailhog');
  });
});
