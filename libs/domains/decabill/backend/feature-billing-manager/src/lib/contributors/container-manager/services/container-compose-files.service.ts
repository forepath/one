import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

import {
  BadRequestException,
  type HttpException,
  Injectable,
  Logger,
  type OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';

import {
  CONTAINER_COMPOSE_BUSY_CODE,
  CONTAINER_COMPOSE_TOO_COMPLEX_CODE,
  CONTAINER_COMPOSE_TOO_LARGE_CODE,
} from '../constants/container-manager.constants';
import {
  COMPOSE_JOB_MAX_BYTES,
  type ComposeJobArgs,
  composeJobFailure,
  type ComposeJobName,
  type ComposeJobReply,
  type ComposeJobRequest,
  type ComposeJobResult,
  composeJobValue,
} from '../utils/container-compose-jobs.utils';
import {
  assertReadableYaml,
  ComposeDocumentError,
  ComposeTooComplexError,
  ComposeTooLargeError,
} from '../utils/container-yaml.utils';

const WORKER_FILE = 'container-compose.worker.js';
/** Workers at a time; a customer gets one of them. */
const MAX_WORKERS = 2;
const MAX_WAITING = 100;
const MAX_WAITING_PER_CUSTOMER = 3;
/** So long a customer whose file ran out of time goes behind the others (or until a file of theirs is read). */
const SLOW_MS = 60_000;
/** Customers whose turns are remembered. */
const MAX_CUSTOMERS = 1_000;
const JOB_TIMEOUT_MS = 1_000;
const START_TIMEOUT_MS = 15_000;
const MAX_WAIT_MS = 15_000;
/** Deployments have no user waiting for them. */
const MAX_BACKGROUND_WAIT_MS = 120_000;
const IDLE_MS = 60_000;
const RESOURCE_LIMITS = { maxOldGenerationSizeMb: 192, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 };
const MAX_REMEMBERED = 200;
/** A file that ran out of time may only have met a busy server. */
const TIMEOUT_REMEMBERED_MS = 60_000;
/** Small results that are asked for again; changed files are not kept. */
const REMEMBERED_JOBS: readonly ComposeJobName[] = ['inspect', 'check', 'ownershipLabel', 'moduleNetwork', 'storage'];

/** The file was not looked at: too much to do, or the worker does not start. */
export class ComposeUnavailableError extends Error {
  constructor() {
    super('Compose files cannot be read at the moment');
  }
}

export interface ComposeJobOwner {
  /** Customer the file belongs to: one job of a customer runs at a time, and customers take turns. */
  customer: string;
  /** No user waits: the job may wait longer and always gets a place, but no better turn. */
  background?: boolean;
}

interface QueuedJob {
  owner: ComposeJobOwner;
  request: ComposeJobRequest;
  settle: (outcome: Outcome | ComposeUnavailableError) => void;
  timer?: NodeJS.Timeout;
}

interface Outcome {
  reply: ComposeJobReply;
  timedOut?: boolean;
}

interface Turn {
  /** Number of the last job that was started for the customer. */
  served: number;
  slowUntil: number;
}

/**
 * Everything that parses compose files: in a worker thread with a time and a memory limit, because a file of a few
 * KiB can keep the parser busy for minutes. Results of unchanged files are remembered, failures too. The customer who
 * waited longest since the last turn is next, so nobody can hold up the others with many or slow files.
 */
@Injectable()
export class ContainerComposeFilesService implements OnModuleDestroy {
  private readonly logger = new Logger(ContainerComposeFilesService.name);
  private readonly queue: QueuedJob[] = [];
  private readonly active = new Set<string>();
  private readonly workers = new Set<Worker>();
  private readonly idle: Array<{ worker: Worker; timer: NodeJS.Timeout }> = [];
  private readonly remembered = new Map<string, { reply: ComposeJobReply; until: number }>();
  private readonly running = new Map<string, Promise<ComposeJobReply>>();
  private readonly turns = new Map<string, Turn>();
  private started = 0;

  /** Next to `main.js` in the build, for the API, the worker and the scheduler. */
  protected workerFile(): string {
    return join(__dirname, WORKER_FILE);
  }

  async onModuleDestroy(): Promise<void> {
    for (const { timer } of this.idle.splice(0)) clearTimeout(timer);

    for (const job of this.queue.splice(0)) job.settle(new ComposeUnavailableError());

    await Promise.all([...this.workers].map(async (worker) => await worker.terminate()));
  }

  /** Throws a `ComposeDocumentError` for files that cannot be used and `ComposeUnavailableError` when not looked at. */
  async run<K extends ComposeJobName>(
    owner: ComposeJobOwner,
    name: K,
    ...args: ComposeJobArgs<K>
  ): Promise<ComposeJobResult<K>> {
    assertReadableYaml(args[0] as string, COMPOSE_JOB_MAX_BYTES[name]);

    const request: ComposeJobRequest = { name, args };

    if (!REMEMBERED_JOBS.includes(name)) {
      return composeJobValue((await this.enqueue(owner, request)).reply) as ComposeJobResult<K>;
    }

    const key = createHash('sha256').update(JSON.stringify(request)).digest('base64');
    const known = this.recall(key);

    if (known) return composeJobValue(known) as ComposeJobResult<K>;

    let running = this.running.get(key);

    if (!running) {
      running = this.enqueue(owner, request)
        .then(({ reply, timedOut }) => {
          this.remember(key, reply, timedOut ? TIMEOUT_REMEMBERED_MS : Number.POSITIVE_INFINITY);

          return reply;
        })
        .finally(() => this.running.delete(key));
      this.running.set(key, running);
    }

    return composeJobValue(await running) as ComposeJobResult<K>;
  }

  private recall(key: string): ComposeJobReply | null {
    const entry = this.remembered.get(key);

    if (!entry) return null;

    this.remembered.delete(key);

    if (entry.until < Date.now()) return null;

    // Used last, dropped last.
    this.remembered.set(key, entry);

    return entry.reply;
  }

  private remember(key: string, reply: ComposeJobReply, forMs: number): void {
    this.remembered.set(key, { reply, until: Date.now() + forMs });

    if (this.remembered.size > MAX_REMEMBERED) this.remembered.delete(this.remembered.keys().next().value as string);
  }

  private async enqueue(owner: ComposeJobOwner, request: ComposeJobRequest): Promise<Outcome> {
    const own = this.queue.filter((job) => job.owner.customer === owner.customer && !job.owner.background);

    if (!owner.background && (own.length >= MAX_WAITING_PER_CUSTOMER || !this.hasRoom(owner.customer))) {
      throw new ComposeUnavailableError();
    }

    return await new Promise<Outcome>((resolve, reject) => {
      const job: QueuedJob = {
        owner,
        request,
        settle: (outcome) => {
          clearTimeout(job.timer);

          if (outcome instanceof ComposeUnavailableError) reject(outcome);
          else resolve(outcome);
        },
      };

      job.timer = setTimeout(
        () => {
          this.queue.splice(this.queue.indexOf(job), 1);
          job.settle(new ComposeUnavailableError());
        },
        owner.background ? MAX_BACKGROUND_WAIT_MS : MAX_WAIT_MS,
      );
      this.queue.push(job);
      this.next();
    });
  }

  /** A place in the queue; when it is full, one of a customer with slow files is taken. */
  private hasRoom(customer: string): boolean {
    if (this.queue.length < MAX_WAITING) return true;

    if (this.isSlow(customer)) return false;

    const slow = this.queue.filter((job) => !job.owner.background && this.isSlow(job.owner.customer)).pop();

    if (!slow) return false;

    this.queue.splice(this.queue.indexOf(slow), 1);
    slow.settle(new ComposeUnavailableError());

    return true;
  }

  private isSlow(customer: string): boolean {
    return (this.turns.get(customer)?.slowUntil ?? 0) > Date.now();
  }

  /** The customer without a running job whose last turn is the longest ago; those with slow files come last. */
  private nextIndex(): number {
    let best = -1;
    let bestRank: [boolean, number] = [true, 0];

    this.queue.forEach(({ owner: { customer } }, index) => {
      if (this.active.has(customer)) return;

      const rank: [boolean, number] = [this.isSlow(customer), this.turns.get(customer)?.served ?? 0];

      if (best < 0 || (rank[0] === bestRank[0] ? rank[1] < bestRank[1] : bestRank[0])) {
        best = index;
        bestRank = rank;
      }
    });

    return best;
  }

  /** Starts waiting jobs of customers that have none running. */
  private next(): void {
    while (this.active.size < MAX_WORKERS) {
      const index = this.nextIndex();

      if (index < 0) return;

      const [job] = this.queue.splice(index, 1) as [QueuedJob];
      const { customer } = job.owner;

      clearTimeout(job.timer);
      this.active.add(customer);
      this.started += 1;
      this.takeTurn(customer, { served: this.started, slowUntil: this.turns.get(customer)?.slowUntil ?? 0 });
      void this.work(job.request)
        .then(
          (outcome) => {
            this.takeTurn(customer, {
              served: this.turns.get(customer)?.served ?? this.started,
              slowUntil: outcome.timedOut ? Date.now() + SLOW_MS : 0,
            });
            job.settle(outcome);
          },
          (error: unknown) => {
            this.logger.error(`The compose file worker failed: ${error instanceof Error ? error.message : error}`);
            job.settle(new ComposeUnavailableError());
          },
        )
        .finally(() => {
          this.active.delete(customer);
          this.next();
        });
    }
  }

  /** Remembered in the order of the turns; the oldest are forgotten (they would be first again anyway). */
  private takeTurn(customer: string, turn: Turn): void {
    this.turns.delete(customer);
    this.turns.set(customer, turn);

    if (this.turns.size > MAX_CUSTOMERS) this.turns.delete(this.turns.keys().next().value as string);
  }

  private async work(request: ComposeJobRequest): Promise<Outcome> {
    const worker = this.reuse() ?? (await this.start());
    let reply: unknown;

    try {
      reply = await answer(worker, JOB_TIMEOUT_MS, () => worker.postMessage(request));
    } catch (error: unknown) {
      void worker.terminate();

      if ((error as { code?: string }).code !== 'ERR_WORKER_OUT_OF_MEMORY') throw error;

      reply = undefined;
    }

    if (reply === undefined) {
      void worker.terminate();

      return { reply: composeJobFailure(new ComposeTooComplexError()), timedOut: true };
    }

    this.rest(worker);

    return { reply: reply as ComposeJobReply };
  }

  private async start(): Promise<Worker> {
    const file = this.workerFile();

    if (!existsSync(file)) throw new Error(`${file} is missing`);

    // Nothing of this process (environment, flags) is needed to read a file.
    const worker = new Worker(file, { env: {}, execArgv: [], resourceLimits: RESOURCE_LIMITS });

    this.workers.add(worker);
    worker.once('exit', () => this.workers.delete(worker));
    // Errors between jobs end the worker; `reuse` skips it.
    worker.on('error', () => this.workers.delete(worker));

    try {
      if ((await answer(worker, START_TIMEOUT_MS)) !== 'ready') throw new Error('it does not start');
    } catch (error: unknown) {
      void worker.terminate();

      throw error;
    }

    return worker;
  }

  private rest(worker: Worker): void {
    const entry = {
      worker,
      timer: setTimeout(() => {
        this.idle.splice(this.idle.indexOf(entry), 1);
        void worker.terminate();
      }, IDLE_MS),
    };

    entry.timer.unref();
    worker.unref();
    this.idle.push(entry);
  }

  private reuse(): Worker | null {
    for (let entry = this.idle.pop(); entry; entry = this.idle.pop()) {
      clearTimeout(entry.timer);

      if (this.workers.has(entry.worker)) {
        entry.worker.ref();

        return entry.worker;
      }
    }

    return null;
  }
}

/** Next message of a worker; undefined when the time is up. */
async function answer(worker: Worker, timeoutMs: number, ask?: () => void): Promise<unknown> {
  return await new Promise<unknown>((resolve, reject) => {
    const done = (finish: () => void) => {
      clearTimeout(timer);
      worker.off('message', onMessage).off('error', onError).off('exit', onExit);
      finish();
    };
    const onMessage = (message: unknown) => done(() => resolve(message));
    const onError = (error: unknown) => done(() => reject(error));
    const onExit = () => done(() => reject(new Error('it ended')));
    // An answer that arrived while this process was busy still counts: messages are read before `setImmediate` runs.
    const timer = setTimeout(() => setImmediate(() => done(() => resolve(undefined))), timeoutMs);

    worker.on('message', onMessage).on('error', onError).on('exit', onExit);
    ask?.();
  });
}

/** Problems of the file are the customer's to solve; null: another error. */
export function composeFileException(error: unknown): HttpException | null {
  if (error instanceof ComposeUnavailableError) {
    return new ServiceUnavailableException({ message: error.message, code: CONTAINER_COMPOSE_BUSY_CODE });
  }

  if (error instanceof ComposeTooLargeError) {
    return new BadRequestException({ message: error.message, code: CONTAINER_COMPOSE_TOO_LARGE_CODE });
  }

  if (error instanceof ComposeTooComplexError) {
    return new BadRequestException({ message: error.message, code: CONTAINER_COMPOSE_TOO_COMPLEX_CODE });
  }

  return error instanceof ComposeDocumentError ? new BadRequestException(error.message) : null;
}
