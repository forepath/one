import { createWakeUp } from './wake-up.utils';

describe('createWakeUp', () => {
  it('wakes the one that waits', async () => {
    const wakeUp = createWakeUp();
    const waiting = wakeUp.wait();

    wakeUp.wake();
    await expect(waiting).resolves.toBeUndefined();
    expect(() => wakeUp.wake()).not.toThrow();
  });
});
