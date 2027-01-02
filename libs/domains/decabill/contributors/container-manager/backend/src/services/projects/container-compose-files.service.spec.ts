import { writeFileSync } from 'node:fs';

import { Logger } from '@nestjs/common';

import { buildComposeWorker } from '../../testing/compose-files.testing';
import { ComposeDocumentError } from '../../utils/compose/compose-document-error.utils';
import { composeFileException } from '../../utils/compose/compose-project-checks.utils';
import { ComposeTooComplexError } from '../../utils/compose/compose-too-complex-error.utils';
import { ComposeTooLargeError } from '../../utils/compose/compose-too-large-error.utils';
import { ComposeUnavailableError } from '../../utils/compose/compose-unavailable-error.utils';

import { ContainerComposeFilesService } from './container-compose-files.service';

const COMPOSE = 'services: { web: { image: x, ports: ["80:80"], volumes: ["data:/d"], mem_limit: 1g } }';
/** Passes the cheap checks and keeps the parser busy for longer than a job may take. */
const slow = (seed: string) =>
  `x: &a { ${seed}: 1, ${Array.from({ length: 11_000 }, (_, i) => `k${i.toString(36)}: 1`).join(', ')} }\n` +
  Array.from({ length: 99 }, (_, i) => `s${i}: { <<: *a }`).join('\n');

class Files extends ContainerComposeFilesService {
  file = '';

  protected override workerFile(): string {
    return this.file;
  }
}

describe('ContainerComposeFilesService', () => {
  const built = buildComposeWorker();
  let files: Files;

  beforeEach(() => {
    files = new Files();
    files.file = built.file;
  });

  afterEach(async () => await files.onModuleDestroy());

  afterAll(() => built.remove());

  it('does every job in the worker', async () => {
    const owner = { customer: 'u1' };

    expect(await files.run(owner, 'inspect', COMPOSE, [])).toEqual({
      limits: [expect.objectContaining({ service: 'web', memoryBytes: 1024 ** 3 })],
      hints: [{ code: 'ignored_option', service: 'web', value: 'mem_limit' }],
    });
    expect(await files.run(owner, 'check', COMPOSE, { envText: '', env: [], portLimit: 500 })).toMatchObject({
      ports: [{ protocol: 'tcp', from: 80, to: 80 }],
      reserved: false,
      storage: { services: [{ service: 'web', mounts: [{ key: 'data', target: '/d' }] }], problems: [] },
    });
    expect(await files.run(owner, 'ownershipLabel', COMPOSE)).toBe(false);

    const id = '00000000-0000-4000-8000-000000000001';
    const file = await files.run(owner, 'deployFile', COMPOSE, [], { volumes: { data: id }, images: {} }, 1370);

    expect(file).toContain('driver.mtu');
    expect(file).toContain(`node.labels.io.decabill.volume.${id}==1`);
    expect(await files.run(owner, 'unprotected', file, { ids: [id], pluginKeys: [] })).toBeNull();
    expect(await files.run(owner, 'unprotected', COMPOSE, { ids: [id], pluginKeys: [] })).toBe('web');
    expect(
      await files.run(owner, 'writeLimits', COMPOSE, { web: { cpus: 1, memoryBytes: null, pids: null } }),
    ).toContain('cpus: "1"');
    expect(files['workers'].size).toBe(1);
  });

  it('passes the kind of an error on', async () => {
    const run = (text: string) => files.run({ customer: 'u1' }, 'check', text, { envText: '', env: [], portLimit: 5 });

    await expect(run('services: [')).rejects.toThrow(ComposeDocumentError);
    await expect(run('services: { a: { ports: ["1-9:1-9"] } }')).rejects.toThrow('At most 5 published ports');
    await expect(run('#'.repeat(128 * 1024 + 1))).rejects.toThrow(ComposeTooLargeError);
    await expect(run(`a: ${'!x '.repeat(40_000)}`)).rejects.toThrow(ComposeTooComplexError);
  });

  it('stops a file that takes too long, remembers it and goes on with the next', async () => {
    let longest = 0;
    let last = performance.now();
    const pulse = setInterval(() => {
      longest = Math.max(longest, performance.now() - last);
      last = performance.now();
    }, 10);
    const start = performance.now();

    await expect(files.run({ customer: 'u1' }, 'inspect', slow('a'), [])).rejects.toThrow(ComposeTooComplexError);
    clearInterval(pulse);
    // The process itself went on working all the time.
    expect(longest).toBeLessThan(500);
    expect(performance.now() - start).toBeLessThan(5_000);

    const again = performance.now();

    await expect(files.run({ customer: 'u1' }, 'inspect', slow('a'), [])).rejects.toThrow(ComposeTooComplexError);
    expect(performance.now() - again).toBeLessThan(100);
    expect(await files.run({ customer: 'u1' }, 'ownershipLabel', COMPOSE)).toBe(false);
  });

  it('gives a customer one worker, leaves the other one free and limits the queue', async () => {
    const flood = Array.from({ length: 6 }, (_, i) =>
      files.run({ customer: 'u1' }, 'inspect', slow(`f${i}`), []).catch((error: unknown) => error),
    );

    // One runs, three wait.
    expect(await flood[4]).toBeInstanceOf(ComposeUnavailableError);
    expect(await flood[5]).toBeInstanceOf(ComposeUnavailableError);
    expect(await files.run({ customer: 'u2' }, 'ownershipLabel', COMPOSE)).toBe(false);
    expect(files['workers'].size).toBeLessThanOrEqual(2);

    await files.onModuleDestroy();
    await Promise.all(flood);
    expect(files['workers'].size).toBe(0);
  });

  describe('order', () => {
    /** Jobs that end when they are told to, in place of the worker. */
    function manual() {
      const started: string[] = [];
      const ends: Array<(timedOut: boolean) => void> = [];

      jest.spyOn(files as unknown as { work: (request: { args: string[] }) => unknown }, 'work').mockImplementation(
        ({ args }) =>
          new Promise((resolve) => {
            started.push(args[0] as string);
            ends.push((timedOut) => resolve({ reply: { ok: true, value: false }, timedOut }));
          }),
      );

      const run = (customer: string, text: string, background = false) =>
        void files.run({ customer, background }, 'ownershipLabel', text).catch(() => started.push(`refused ${text}`));
      const end = async (timedOut = false) => {
        ends.shift()?.(timedOut);
        await new Promise((resolve) => setImmediate(resolve));
      };

      return { started, run, end };
    }

    it('takes the customer whose last turn is the longest ago, deploys in the background too', async () => {
      const { started, run, end } = manual();

      for (const text of ['a1', 'a2', 'a3']) run('a', text);

      for (const text of ['b1', 'b2']) run('b', text);

      run('c', 'c1');
      run('d', 'd1', true);

      expect(started).toEqual(['a1', 'b1']);

      for (let job = 0; job < 7; job += 1) await end();

      expect(started).toEqual(['a1', 'b1', 'c1', 'd1', 'a2', 'b2', 'a3']);
    });

    it('puts customers whose files ran out of time behind all others', async () => {
      const { started, run, end } = manual();

      for (const text of ['a1', 'a2', 'a3']) run('a', text);

      run('b', 'b1');
      await end(true);
      await end();

      // `a` is running again (nobody else waited); from now on everybody else goes first.
      for (const text of ['b2', 'b3']) run('b', text);

      run('c', 'c1');
      await end(true);
      await end();
      await end();
      await end();
      expect(started).toEqual(['a1', 'b1', 'a2', 'b2', 'c1', 'b3', 'a3']);
    });
  });

  it('serves a small file within seconds while five customers send slow ones', async () => {
    let attacking = true;
    const nested = (seed: number) => `x${seed}: ${'['.repeat(125 * 1024)}`;
    let seed = 0;
    const attack = async (customer: string) => {
      while (attacking) {
        await files.run({ customer }, 'inspect', nested((seed += 1))).catch(() => undefined);
        // Refused at once because three wait already: tried again as a script would.
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    };
    const attackers = Array.from({ length: 50 }, (_, index) => attack(`attacker-${index % 5}`));

    await new Promise((resolve) => setTimeout(resolve, 3_000));

    const waits: number[] = [];

    for (let save = 0; save < 4; save += 1) {
      const start = performance.now();

      await files.run({ customer: 'shop' }, 'check', `${COMPOSE} # ${save}`, { envText: '', env: [], portLimit: 500 });
      waits.push(Math.round(performance.now() - start));
    }

    process.stdout.write(`compose queue under attack, ms per save: ${waits.join(', ')}\n`);
    expect(Math.max(...waits)).toBeLessThan(5_000);
    attacking = false;
    await files.onModuleDestroy();
    await Promise.all(attackers);
  }, 60_000);

  it('reads the same file once for requests at the same time', async () => {
    const work = jest.spyOn(files as unknown as { work: () => Promise<unknown> }, 'work');

    await Promise.all([1, 2, 3].map(() => files.run({ customer: 'u1' }, 'inspect', COMPOSE, [])));
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('treats a worker that runs out of memory as a file that is too complex', async () => {
    const memory = buildComposeWorker();

    writeFileSync(
      memory.file,
      `const { parentPort } = require('node:worker_threads');
       parentPort.on('message', () => { const all = []; for (;;) all.push(new Array(1e5).fill({}).map(() => ({}))); });
       parentPort.postMessage('ready');`,
    );
    files.file = memory.file;
    await expect(files.run({ customer: 'u1' }, 'inspect', COMPOSE, [])).rejects.toThrow(ComposeTooComplexError);
    memory.remove();
  });

  it('reports a missing worker as unavailable', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();

    files.file = '/nowhere/worker.js';

    const failure = await files.run({ customer: 'u1' }, 'inspect', COMPOSE, []).catch((reason: unknown) => reason);

    expect(composeFileException(failure)).toMatchObject({
      status: 503,
      response: { code: 'CONTAINER_COMPOSE_BUSY' },
    });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
