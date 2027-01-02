import { readQueueWorkerConcurrency } from '../queue-connection.config';

export interface QueueDefinition {
  name: string;
  /** Jobs at the same time per worker. Without a value, `QUEUE_WORKER_CONCURRENCY` applies. */
  concurrency?: number;
  /**
   * How long BullMQ waits for a sign of life of the worker before it gives the job to another one. Raise it only for
   * work that blocks the process for a long time.
   */
  lockDurationMs?: number;
}

/** Fixed paths of the queues API, which a queue name would hide. */
const RESERVED_QUEUE_NAMES: ReadonlySet<string> = new Set(['schedules', 'children']);
const QUEUE_NAME_PATTERN = /^[a-z][a-z0-9-]*$/;

/** The queues of an application. Names are unique, lower case and not reserved. */
export function defineQueues<const T extends readonly QueueDefinition[]>(queues: T): T {
  const seen = new Set<string>();

  for (const { name, concurrency } of queues) {
    if (!QUEUE_NAME_PATTERN.test(name)) {
      throw new Error(`Invalid queue name "${name}": use lower case letters, digits and "-"`);
    }

    if (RESERVED_QUEUE_NAMES.has(name)) {
      throw new Error(`The queue name "${name}" is reserved`);
    }

    if (seen.has(name)) {
      throw new Error(`The queue "${name}" is defined twice`);
    }

    if (concurrency !== undefined && (!Number.isInteger(concurrency) || concurrency < 1)) {
      throw new Error(`The queue "${name}" needs a concurrency of at least 1`);
    }

    seen.add(name);
  }

  return queues;
}

/** Setting with the number of parallel jobs of one queue, e.g. `QUEUE_WORKER_CONCURRENCY_AGENT_RUNS`. */
export function queueConcurrencySetting(queueName: string): string {
  return `QUEUE_WORKER_CONCURRENCY_${queueName.toUpperCase().replace(/-/g, '_')}`;
}

/** Own setting of the queue, then its starting value, then `QUEUE_WORKER_CONCURRENCY`. */
export function readQueueConcurrency(queue: QueueDefinition, env: NodeJS.ProcessEnv = process.env): number {
  const own = Number(env[queueConcurrencySetting(queue.name)]?.trim() || NaN);

  if (Number.isInteger(own) && own > 0) {
    return own;
  }

  return queue.concurrency ?? readQueueWorkerConcurrency(env);
}

/** Names in `QUEUE_WORKER_QUEUES`. Empty means that the worker serves all queues. */
export function readServedQueueNames(env: NodeJS.ProcessEnv): string[] {
  return (env.QUEUE_WORKER_QUEUES ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
}

/** Queues this worker serves: the list in `QUEUE_WORKER_QUEUES`, or all when it is empty. */
export function selectWorkerQueues<T extends QueueDefinition>(
  queues: readonly T[],
  env: NodeJS.ProcessEnv = process.env,
): T[] {
  const wanted = readServedQueueNames(env);

  if (wanted.length === 0) {
    return [...queues];
  }

  const unknown = wanted.filter((name) => !queues.some((queue) => queue.name === name));

  if (unknown.length > 0) {
    throw new Error(
      `QUEUE_WORKER_QUEUES names unknown queues: ${unknown.join(', ')}. Known: ${queues.map((q) => q.name).join(', ')}`,
    );
  }

  return queues.filter((queue) => wanted.includes(queue.name));
}
