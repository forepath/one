import { NotYetError } from './not-yet-error.utils';

describe('NotYetError', () => {
  it('tells what has to finish first', () => {
    expect(new NotYetError('the record')).toBeInstanceOf(Error);
    expect(new NotYetError('the record').message).toBe('the record');
  });
});
