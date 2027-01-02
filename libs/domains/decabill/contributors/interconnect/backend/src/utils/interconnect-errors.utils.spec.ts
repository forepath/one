import { BadRequestException, ConflictException } from '@nestjs/common';

import {
  conflictMessage,
  errorMessage,
  getCallerId,
  limitReached,
  readOnlyError,
  unwrap,
} from './interconnect-errors.utils';

describe('interconnect-errors.utils', () => {
  it('needs somebody who is signed in', () => {
    expect(getCallerId({ userId: 'u1' })).toBe('u1');
    expect(() => getCallerId({})).toThrow('User not authenticated');
  });

  it('gives the value of a check or says what is wrong', () => {
    expect(unwrap({ value: 5 })).toBe(5);
    expect(() => unwrap({ error: 'Too small' })).toThrow(new BadRequestException('Too small'));
  });

  it('names the reason with a code for the console', () => {
    expect(limitReached('Too many').getResponse()).toEqual({
      message: 'Too many',
      code: 'INTERCONNECT_LIMIT_REACHED',
    });
    expect(readOnlyError().getResponse()).toMatchObject({ code: 'INTERCONNECT_READ_ONLY' });
  });

  it('reads the text of any error, and the one inside a conflict', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom');
    expect(errorMessage('text')).toBe('text');
    expect(conflictMessage(new ConflictException({ message: 'In use', code: 'X' }))).toBe('In use');
    expect(conflictMessage(new Error('boom'))).toBe('boom');
  });
});
