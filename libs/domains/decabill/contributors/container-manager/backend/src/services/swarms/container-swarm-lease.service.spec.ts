import { ContainerSwarmLeaseService } from './container-swarm-lease.service';

describe('ContainerSwarmLeaseService', () => {
  const swarms = { lease: jest.fn(), release: jest.fn(), findById: jest.fn() };
  const service = new ContainerSwarmLeaseService(swarms as never);

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    swarms.lease.mockResolvedValue(true);
    swarms.findById.mockResolvedValue({ id: 's1' });
  });

  afterEach(() => jest.useRealTimers());

  it('extends the lease while it works and gives it back, also after an error', async () => {
    let finish = (): void => undefined;
    const work = service.withLease('s1', async () => await new Promise<void>((resolve) => (finish = resolve)));

    await jest.advanceTimersByTimeAsync(80_000);
    expect(swarms.lease).toHaveBeenCalledTimes(3);
    finish();
    await work;
    expect(swarms.release).toHaveBeenCalledWith('s1', swarms.lease.mock.calls[0][1]);

    await expect(
      service.withLease('s1', async () => {
        throw new Error('failed');
      }),
    ).rejects.toThrow('failed');
    expect(swarms.release).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('does nothing while another process works, and knows swarms that are gone', async () => {
    const work = jest.fn();

    swarms.lease.mockResolvedValue(false);
    await expect(service.withLease('s1', work)).resolves.toBe('busy');
    swarms.findById.mockResolvedValue(null);
    await expect(service.withLease('s1', work)).resolves.toBeNull();
    expect(work).not.toHaveBeenCalled();
  });

  it('waits a while for the pass that runs', async () => {
    swarms.lease.mockResolvedValueOnce(false).mockResolvedValueOnce(false);
    const waited = service.exclusively('s1', async () => 'done');

    await jest.advanceTimersByTimeAsync(2_000);
    await expect(waited).resolves.toBe('done');

    swarms.lease.mockResolvedValue(false);
    const gaveUp = service.exclusively('s1', async () => 'done', 2);

    await jest.advanceTimersByTimeAsync(2_000);
    await expect(gaveUp).resolves.toBeNull();
  });
});
