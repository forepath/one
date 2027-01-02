import { createTestSetting } from '../testing/settings.testing';

import { isChanged, isOutdated, toShownValue } from './setting-draft.utils';

describe('drafts of settings', () => {
  const secret = createTestSetting({ type: 'secret', sensitive: true });

  it('start with the own value, otherwise with what applies, and never with a secret', () => {
    expect(toShownValue(createTestSetting(), null)).toBe('mailhog');
    expect(toShownValue(createTestSetting({ value: '' }), null)).toBe('');
    expect(toShownValue(secret, null)).toBe('');
    expect(toShownValue(createTestSetting(), { value: 'typed', version: '0' })).toBe('typed');
  });

  it('are only saved with a different value', () => {
    expect(isChanged(createTestSetting(), null)).toBe(false);
    expect(isChanged(createTestSetting(), { value: 'mailhog', version: '0' })).toBe(false);
    expect(isChanged(createTestSetting(), { value: '', version: '0' })).toBe(true);
    expect(isChanged(secret, { value: '', version: '0' })).toBe(false);
  });

  it('know when somebody else was faster', () => {
    expect(isOutdated(createTestSetting({ version: 'v1' }), { value: 'typed', version: '0' })).toBe(true);
    expect(isOutdated(createTestSetting({ version: 'v1' }), { value: 'typed', version: 'v1' })).toBe(false);
    expect(isOutdated(createTestSetting({ version: 'v1' }), null)).toBe(false);
  });
});
