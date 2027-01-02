import { referencesErrorMessage } from './references-error.utils';

describe('referencesErrorMessage', () => {
  it('says what the server has answered', () => {
    expect(referencesErrorMessage({ error: { message: ['a', 'b'] } })).toBe('a, b');
    expect(referencesErrorMessage({ error: { message: 'Taken' } })).toBe('Taken');
  });

  it('has words of its own without an answer', () => {
    expect(referencesErrorMessage(null)).toBe('The request failed. Please try again.');
  });
});
