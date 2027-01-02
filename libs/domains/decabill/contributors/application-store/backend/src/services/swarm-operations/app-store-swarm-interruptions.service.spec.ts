import {
  tenant,
  type Stage,
  stage,
  copyOf,
  restart,
  choose,
  install,
  row,
  run,
  outcome,
} from '../../testing/kill-stage.testing';
import { customer, SWARM } from '../../testing/store-servers.testing';

/** Every call takes minutes: `KILL_STRIDE=1` after a change of the phases. */
const STRIDE = Number(process.env['KILL_STRIDE'] ?? 7);
const FIRST = Number(process.env['KILL_FIRST'] ?? 1);

describe('a process that is killed', () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] }));
  afterEach(() => jest.useRealTimers());

  const scenarios: Record<string, { prepare?: (s: Stage) => Promise<void>; request: (s: Stage) => Promise<unknown> }> =
    {
      install: { request: install },
      change: {
        request: ({ t, ...s }) =>
          tenant(() =>
            t.service.change(
              SWARM,
              row({ t, ...s })?.id as string,
              { values: { GREETING: 'hi' }, http: { web: { enabled: false } } } as never,
              customer,
            ),
          ),
      },
      redeploy: { request: (s) => tenant(() => s.t.service.redeploy(SWARM, row(s)?.id as string, customer)) },
      update: { request: (s) => update(s) },
      'update that fails': {
        prepare: async ({ world }) => void (world.swarms.broken = ['acme/shop:2']),
        request: (s) => update(s),
      },
      'update that crashes': {
        prepare: async ({ world }) => void (world.swarms.exiting = ['acme/shop:2']),
        request: (s) => update(s),
      },
      'change of an update that waits for its containers': {
        prepare: async (s) => await waiting(s),
        request: async (s) => {
          const { t, world } = s;

          await tenant(() =>
            t.service.change(SWARM, row(s)?.id as string, { values: { GREETING: 'hi' } } as never, customer),
          );
          world.swarms.broken = [];
        },
      },
      'another entry server while an update waits for its containers': {
        prepare: async (s) => await waiting(s),
        request: async (s) => {
          await choose(s, s.next);
          s.world.swarms.broken = [];
        },
      },
      'removal of an update that waits for its containers': {
        prepare: async (s) => await waiting(s),
        request: (s) =>
          tenant(() =>
            s.t.service.remove(SWARM, row(s)?.id as string, { deleteData: true, confirm: 'one' } as never, customer),
          ),
      },
      'entry server': { request: (s) => choose(s, s.next) },
      removal: {
        request: (s) =>
          tenant(() =>
            s.t.service.remove(SWARM, row(s)?.id as string, { deleteData: true, confirm: 'one' } as never, customer),
          ),
      },
    };
  const waiting = async (s: Stage) => {
    s.world.swarms.broken = ['acme/shop:2'];
    await update(s);
    await run(s, 2);
    expect([...s.world.operationRows.values()].at(-1)?.progress.phase).toBe('settling');
  };
  const update = (s: Stage) =>
    tenant(() => s.t.service.update(SWARM, row(s)?.id as string, { version: '1.1.0' } as never, customer));

  for (const [name, { prepare, request }] of Object.entries(scenarios)) {
    it(`at any point (${name}) leaves work that another one finishes`, async () => {
      const s = await stage();

      if (name !== 'install') {
        await install(s);
        await run(s, 4);
        expect(row(s)).toMatchObject({ status: 'running', webError: null });
      }

      await prepare?.(s);
      await request(s);

      const now = Date.now();
      const follow = async (one: Stage) => await run(one, name === 'update that fails' ? 24 : 8);
      const whole = copyOf(s);

      await follow(whole);

      const calls = whole.world.calls;
      const expected = outcome(whole);

      expect(calls).toBeGreaterThan(20);

      for (let call = FIRST; call <= calls; call += STRIDE) {
        for (const done of [false, true]) {
          const killed = copyOf(s);

          jest.setSystemTime(now);
          killed.world.killAt = { call, done };
          await follow(killed).catch(() => undefined);
          killed.t = restart(killed.world);
          // The lease of the process that was killed ends first.
          jest.setSystemTime(Date.now() + 4 * 60_000);
          await follow(killed);

          try {
            expect(outcome(killed)).toEqual(expected);
          } catch (error) {
            throw new Error(
              `Killed at call ${call} (${done ? 'after' : 'before'} it worked): ${(error as Error).message}`,
            );
          }
        }
      }
    }, 600_000);
  }

  it('does not run a finished step of an update again', async () => {
    const s = await stage();

    await install(s);
    await run(s, 4);
    await update(s);

    const exec = jest.spyOn(s.world.swarms, 'execInService');

    exec.mockImplementationOnce(async () => ({ code: 0, stdout: '', stderr: '' }));
    exec.mockImplementationOnce(async () => {
      s.world.dead = true;
      throw new Error('killed');
    });
    await run(s, 1).catch(() => undefined);
    exec.mockRestore();
    s.t = restart(s.world);
    jest.setSystemTime(Date.now() + 4 * 60_000);
    await run(s);
    expect(s.world.swarms.commands).toEqual(['as-one_web: check', 'as-one_web: migrate', 'as-one_web: tidy']);
  });

  it('does not lose its work to a process that woke up late', async () => {
    const s = await stage();

    await install(s);

    const [{ id }] = [...s.world.operationRows.values()];
    const late = (await s.t.operations.lease(id, 'late', 60)) as never;

    jest.setSystemTime(Date.now() + 61_000);
    await run(s);
    expect(row(s)?.status).toBe('running');
    await expect(s.t.operations.saveLeased(late, 60, { status: 'failed' })).rejects.toThrow('Another process');
    expect(s.world.operationRows.get(id)?.status).toBe('succeeded');
  });
});
