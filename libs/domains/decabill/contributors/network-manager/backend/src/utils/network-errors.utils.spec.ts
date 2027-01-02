import { BadRequestException } from '@nestjs/common';

import {
  busy,
  changeRunning,
  errorMessage,
  isBusy,
  isForeignKeyViolation,
  isIpsBusy,
  isUniqueViolation,
  notEnabled,
  unwrap,
} from './network-errors.utils';

describe('errors', () => {
  it('tell a running change from IDS / IPS that is being set up', () => {
    expect([changeRunning(), busy(), notEnabled(), new Error('x')].map(isBusy)).toEqual([true, false, false, false]);
    expect([changeRunning(), busy(), notEnabled(), new Error('x')].map(isIpsBusy)).toEqual([false, true, false, false]);
  });

  it('recognize violations of the database, also inside the error of the query', () => {
    expect(isUniqueViolation({ driverError: { code: '23505' } })).toBe(true);
    expect(isUniqueViolation({ code: '23503' })).toBe(false);
    expect(isForeignKeyViolation({ code: '23503' })).toBe(true);
    expect(isForeignKeyViolation(null)).toBe(false);
  });

  it('turn a failed validation into a wrong request', () => {
    expect(unwrap({ value: 22 })).toBe(22);
    expect(() => unwrap({ error: 'Invalid port' })).toThrow(new BadRequestException('Invalid port'));
  });

  it('have a message whatever was thrown', () => {
    expect([new Error('no answer'), 'text'].map(errorMessage)).toEqual(['no answer', 'text']);
  });
});
