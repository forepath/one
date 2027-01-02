import { BACKUP_EXIT_CODES } from '../constants/backup-model.constants';

import { backupErrorOfExit, backupExitCode } from './backup-exit-codes.utils';

describe('exit codes', () => {
  it('translate both ways', () => {
    for (const [code, error] of Object.entries(BACKUP_EXIT_CODES)) {
      expect(backupErrorOfExit(Number(code), 'backup_failed')).toBe(error);
      expect(backupExitCode(error)).toBe(Number(code));
    }
  });

  it('use the general reason for everything else', () => {
    expect(backupErrorOfExit(null, 'restore_failed')).toBe('restore_failed');
  });
});
