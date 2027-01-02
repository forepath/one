import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { setup } from '../testing/swarm-services.testing';
import { World } from '../testing/swarm-world.testing';

describe('ContainerSwarmReconcileJob', () => {
  let world: World;
  let t: ReturnType<typeof setup>;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
    t = setup(world);
  });

  afterEach(() => {
    t.stop();
    jest.useRealTimers();
  });

  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  /** Runs passes until nothing is scheduled any more. */
  const settle = async (ms = 30_000) => {
    await jest.advanceTimersByTimeAsync(ms);
  };

  it('checks a few swarms at a time and does not wait for one that hangs', async () => {
    let running = 0;
    let most = 0;
    const order: string[] = [];

    for (let index = 0; index < 10; index += 1) world.swarmRows.set(`s${index}`, { id: `s${index}` } as never);

    jest.spyOn(t.reconciler, 'reconcile').mockImplementation(async (id) => {
      order.push(id);
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, id === 's0' ? 3_600_000 : 1_000));
      running -= 1;
    });
    let done = false;
    const job = tenant(() => t.reconcileJob.run()).then(() => (done = true));

    await settle(10_000);
    expect(order).toEqual(Array.from({ length: 10 }, (_, index) => `s${index}`));
    expect(most).toBe(8);
    expect(done).toBe(false);

    await settle(60_000);
    expect(done).toBe(true);
    await job;
  });
});
