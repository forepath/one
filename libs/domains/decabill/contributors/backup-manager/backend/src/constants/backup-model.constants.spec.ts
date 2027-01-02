import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { BACKUP_ERROR_CODES } from './backup-model.constants';

it('the API description names every reason', () => {
  const spec = readFileSync(join(__dirname, '../spec/openapi.yaml'), 'utf-8');
  const codes = /\n {4}BackupErrorCode:\n[^[]*\[([^\]]*)\]/.exec(spec)?.[1] ?? '';

  expect(
    codes
      .split(',')
      .map((code) => code.trim())
      .filter(Boolean),
  ).toEqual([...BACKUP_ERROR_CODES]);
});
