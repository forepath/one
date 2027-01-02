import { CustomerShare } from './customer-share.utils';

describe('CustomerShare', () => {
  const full = (): Error => new Error('full');

  it('limits what one customer has running, and frees the place after an error', async () => {
    const share = new CustomerShare(1);
    let finish: () => void = () => undefined;
    const running = share.run('a', full, () => new Promise<void>((done) => (finish = done)));

    expect(share.isFull('a')).toBe(true);
    await expect(share.run('a', full, async () => 1)).rejects.toThrow('full');
    await expect(share.run('b', full, async () => 1)).resolves.toBe(1);
    finish();
    await running;
    await expect(share.run('a', full, () => Promise.reject(new Error('broken')))).rejects.toThrow('broken');
    expect(share.isFull('a')).toBe(false);
  });
});
