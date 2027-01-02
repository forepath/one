import { inBackground, onRequest } from './background-work.utils';
import { ServerReachability } from './server-reachability.utils';

describe('background-work.utils: servers that do not answer', () => {
  let servers: ServerReachability;
  let now: number;
  let asked: number;
  const ask = (answer: () => Promise<unknown>, id = 'a') =>
    servers.ask(
      id,
      async () => {
        asked += 1;

        return await answer();
      },
      () => now,
    );
  const off = async () => {
    throw new Error('Timed out waiting for SSH');
  };
  const job = (answer: () => Promise<unknown> = off, id = 'a') => inBackground(() => ask(answer, id));

  beforeEach(() => {
    servers = new ServerReachability();
    now = 0;
    asked = 0;
  });

  it('are always asked when somebody waits, and by jobs at once after any answer', async () => {
    await expect(job()).rejects.toThrow('Timed out');
    await expect(ask(off)).rejects.toThrow('Timed out');
    expect(asked).toBe(2);
    await expect(inBackground(() => onRequest(() => ask(async () => 'yes')))).resolves.toBe('yes');
    await expect(job(async () => 'yes')).resolves.toBe('yes');
  });
});
