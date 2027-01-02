import { inBackground } from './background-work.utils';
import { ServerReachability } from './server-reachability.utils';

describe('server-reachability.utils', () => {
  let servers: ServerReachability;
  let now: number;
  const ask = (answer: () => Promise<unknown>, id = 'a') => servers.ask(id, answer, () => now);
  const off = async () => {
    throw new Error('Timed out waiting for SSH');
  };
  const job = (answer: () => Promise<unknown> = off, id = 'a') => inBackground(() => ask(answer, id));

  beforeEach(() => {
    servers = new ServerReachability();
    now = 0;
  });

  it('a command that took too long is an answer, and another sign of life counts as well', async () => {
    await expect(job(async () => Promise.reject(new Error('SSH command timed out after 1ms')))).rejects.toThrow();
    await expect(job(async () => 'yes')).resolves.toBe('yes');
    await expect(job()).rejects.toThrow('Timed out');
    servers.isBack('a');
    await expect(job(async () => 'yes')).resolves.toBe('yes');
  });

  it('do not concern others', async () => {
    await expect(job()).rejects.toThrow('Timed out');
    await expect(job(async () => 'yes', 'b')).resolves.toBe('yes');
  });
});
