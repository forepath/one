import { profileRoom } from './notice-rooms.utils';

describe('profileRoom', () => {
  it('names the room of a customer', () => {
    expect(profileRoom('p1')).toBe('profile:p1');
  });
});
