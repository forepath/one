import { inBackground } from './background-work.utils';
import { ServerNotAskedError } from './server-not-asked-error.utils';
import { ServerReachability } from './server-reachability.utils';

describe('server-not-asked-error.utils', () => {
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

  it('are asked once per run by jobs', async () => {
    await expect(job()).rejects.toThrow('Timed out');
    await expect(job()).rejects.toBeInstanceOf(ServerNotAskedError);
    await expect(job()).rejects.toBeInstanceOf(ServerNotAskedError);
    expect(asked).toBe(1);
  });

  it('are asked later the longer they are away', async () => {
    const times: number[] = [];

    for (now = 0; now <= 14 * 60_000; now += 30_000) {
      await job().catch((error: unknown) => {
        if (!(error instanceof ServerNotAskedError)) times.push(now / 60_000);
      });
    }

    expect(times).toEqual([0, 1, 3, 8, 13]);
  });
});
