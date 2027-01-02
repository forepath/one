import { BACKUP_ERROR_CODES } from '../constants/backup-model.constants';

import { backupErrorLabel } from './backup-error-labels.utils';

describe('backupErrorLabel', () => {
  it('has a reason in both languages for every code', () => {
    for (const code of BACKUP_ERROR_CODES) {
      expect(backupErrorLabel(code, 'en')).toMatch(/\.$/);
      expect(backupErrorLabel(code, 'de')).not.toBe(backupErrorLabel(code, 'en'));
    }
  });

  it('falls back to the general reason', () => {
    expect(backupErrorLabel('new_code' as never, 'de')).toBe(backupErrorLabel('backup_failed', 'de'));
  });
});
