import { KeyedFifoQueue } from './keyed-fifo-queue.utils';

class BusyError extends Error {}

const tick = () => new Promise((resolve) => setImmediate(resolve));

describe('KeyedFifoQueue', () => {
  it('runs operations of one key one after another and keys independently', async () => {
    const queue = new KeyedFifoQueue(() => new BusyError());
    const order: string[] = [];
    let finishFirst!: () => void;
    const first = queue.run('agent-1', 1000, async () => {
      order.push('first:start');
      await new Promise<void>((resolve) => (finishFirst = resolve));
      order.push('first:end');
    });
    const second = queue.run('agent-1', 1000, async () => {
      order.push('second');
    });
    const other = queue.run('agent-2', 1000, async () => {
      order.push('other');
    });

    await tick();
    await other;
    expect(order).toEqual(['first:start', 'other']);
    finishFirst();
    await Promise.all([first, second]);
    expect(order).toEqual(['first:start', 'other', 'first:end', 'second']);
    expect(queue.size('agent-1')).toBe(0);
  });

  it('releases the slot when the operation throws', async () => {
    const queue = new KeyedFifoQueue(() => new BusyError());

    await expect(
      queue.run('agent-1', 1000, async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    await expect(queue.run('agent-1', 1000, async () => 'next')).resolves.toBe('next');
    expect(queue.size('agent-1')).toBe(0);
  });

  it('rejects a waiter with the configured error after its timeout without running it', async () => {
    const queue = new KeyedFifoQueue(() => new BusyError('busy'));
    let finishFirst!: () => void;
    const first = queue.run('agent-1', 1000, () => new Promise<void>((resolve) => (finishFirst = resolve)));
    const waiter = jest.fn();

    await expect(queue.run('agent-1', 20, async () => waiter())).rejects.toBeInstanceOf(BusyError);
    expect(waiter).not.toHaveBeenCalled();

    // FIFO order stays intact: the next waiter runs after the first holder.
    const third = queue.run('agent-1', 1000, async () => 'third');

    finishFirst();
    await first;
    await expect(third).resolves.toBe('third');
    expect(queue.size('agent-1')).toBe(0);
  });
});
