import { pendingLoginPassword } from './pending-login';

describe('pendingLoginPassword', () => {
  afterEach(() => {
    pendingLoginPassword.clear();
  });

  it('keeps the pending password in memory only', () => {
    const setItem = jest.spyOn(Storage.prototype, 'setItem');

    expect(pendingLoginPassword.get()).toBeNull();

    pendingLoginPassword.set('secret');

    expect(pendingLoginPassword.get()).toBe('secret');
    expect(setItem).not.toHaveBeenCalled();

    pendingLoginPassword.clear();

    expect(pendingLoginPassword.get()).toBeNull();
    setItem.mockRestore();
  });
});
