import { QueryFailedError } from 'typeorm';

import { isUniqueConstraintViolation } from './unique-violation.utils';

describe('isUniqueConstraintViolation', () => {
  it('recognizes the PostgreSQL error 23505', () => {
    expect(isUniqueConstraintViolation(new QueryFailedError('INSERT', [], { code: '23505' } as never))).toBe(true);
  });

  it('does not take other errors for it', () => {
    expect(isUniqueConstraintViolation(new Error('boom'))).toBe(false);
    expect(isUniqueConstraintViolation(new QueryFailedError('INSERT', [], { code: '23503' } as never))).toBe(false);
  });
});
