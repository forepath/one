import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { ConfirmPackageDto } from './confirm-package.dto';

describe('ConfirmPackageDto', () => {
  it('only takes a full checksum', () => {
    const isValid = (checksum: unknown) => validateSync(plainToInstance(ConfirmPackageDto, { checksum })).length === 0;

    expect(isValid('a'.repeat(64))).toBe(true);

    for (const wrong of ['a'.repeat(63), `${'a'.repeat(64)},${'b'.repeat(64)}`, 'A'.repeat(64), '', undefined]) {
      expect(isValid(wrong)).toBe(false);
    }
  });
});
