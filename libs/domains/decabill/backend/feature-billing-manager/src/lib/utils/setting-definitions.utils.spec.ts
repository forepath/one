import {
  globalSetting,
  jobBatchSize,
  jobInterval,
  localizedSettings,
  tenantSetting,
} from './setting-definitions.utils';

describe('definitions of settings', () => {
  it('say who can change them', () => {
    expect(globalSetting('files', 'A', 'boolean', { defaultValue: 'true' })).toEqual({
      key: 'A',
      category: 'files',
      type: 'boolean',
      scope: 'global',
      defaultValue: 'true',
    });
    expect(tenantSetting('documents', 'B', 'text')).toMatchObject({ key: 'B', scope: 'tenant' });
  });

  it('exist once per language for texts on documents', () => {
    expect(localizedSettings('documents', 'TEXT', 'text', { maxLength: 9 })).toEqual([
      tenantSetting('documents', 'TEXT_EN', 'text', { maxLength: 9 }),
      tenantSetting('documents', 'TEXT_DE', 'text', { maxLength: 9 }),
    ]);
  });

  it('of jobs are read at the start', () => {
    expect(jobInterval('INTERVAL', '60000')).toMatchObject({ type: 'duration', restartRequired: true });
    expect(jobBatchSize('SIZE')).toMatchObject({ type: 'integer', min: 1, defaultValue: '100', restartRequired: true });
  });
});
