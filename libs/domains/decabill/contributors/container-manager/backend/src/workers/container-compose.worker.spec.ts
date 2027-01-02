import { parentPort } from 'node:worker_threads';

jest.mock('node:worker_threads', () => ({ parentPort: { on: jest.fn(), postMessage: jest.fn() } }));

describe('container-compose.worker', () => {
  it('says that it is ready and answers every job', async () => {
    const port = parentPort as unknown as { on: jest.Mock; postMessage: jest.Mock };

    await import('./container-compose.worker');
    expect(port.postMessage.mock.calls).toEqual([['ready']]);

    const [event, answer] = port.on.mock.calls[0];

    expect(event).toBe('message');
    answer({ name: 'unknown', args: [] });
    expect(port.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ ok: false }));
  });
});
