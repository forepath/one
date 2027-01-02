import { profileActionErrorMessage } from './profile-action-error.utils';

describe('profileActionErrorMessage', () => {
  it('prefers the message of the server', () => {
    expect(profileActionErrorMessage({ error: { message: 'In use' } }, 'Failed')).toBe('In use');
    expect(profileActionErrorMessage({ error: { message: ['a', 'b'] } }, 'Failed')).toBe('a, b');
  });

  it('falls back without one', () => {
    for (const error of [null, {}, { error: { message: ' ' } }]) {
      expect(profileActionErrorMessage(error, 'Failed')).toBe('Failed');
    }
  });
});
