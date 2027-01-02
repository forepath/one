import { BadRequestException } from '@nestjs/common';

import { errorMessage } from './app-store-errors.utils';

describe('errorMessage', () => {
  it('reads the text of any error', () => {
    expect(errorMessage(new BadRequestException({ message: ['a', 'b'] }))).toBe('a; b');
    expect(errorMessage(new BadRequestException('a'))).toBe('a');
    expect(errorMessage(new Error('b'))).toBe('b');
    expect(errorMessage('c')).toBe('c');
  });
});
