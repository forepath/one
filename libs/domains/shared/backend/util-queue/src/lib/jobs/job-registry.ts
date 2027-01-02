import type { AnyJobDefinition } from './job-definition';
import type { QueueDefinition } from './queue-definition';

export interface RegisteredJob {
  definition: AnyJobDefinition;
  kind: 'find' | 'run';
}

/** All jobs of an application by their name in BullMQ. Mistakes are reported when it starts. */
export class JobRegistry {
  private readonly byName = new Map<string, RegisteredJob>();

  constructor(
    readonly queues: readonly QueueDefinition[],
    readonly definitions: readonly AnyJobDefinition[],
  ) {
    const queueNames = new Set(queues.map(({ name }) => name));
    const scheduleIds = new Set<string>();

    for (const definition of definitions) {
      this.add(definition.unitName, { definition, kind: 'run' });
      this.assertQueue(queueNames, definition, definition.queue);

      if (definition.handsOut) {
        this.add(definition.coordinatorName, { definition, kind: 'find' });
        this.assertQueue(queueNames, definition, definition.coordinatorQueue);
      }

      if (definition.schedule) {
        if (scheduleIds.has(definition.scheduleId)) {
          throw new Error(`The schedule "${definition.scheduleId}" is defined twice`);
        }

        scheduleIds.add(definition.scheduleId);
      }
    }
  }

  find(jobName: string): RegisteredJob | undefined {
    return this.byName.get(jobName);
  }

  /** Every job name BullMQ may hand to a worker of this application. */
  names(): string[] {
    return [...this.byName.keys()];
  }

  scheduled(): AnyJobDefinition[] {
    return this.definitions.filter(({ schedule }) => !!schedule);
  }

  private add(name: string, job: RegisteredJob): void {
    if (this.byName.has(name)) {
      throw new Error(`The job "${name}" is defined twice`);
    }

    this.byName.set(name, job);
  }

  private assertQueue(known: ReadonlySet<string>, definition: AnyJobDefinition, queue: string): void {
    if (!known.has(queue)) {
      throw new Error(`The job "${definition.name}" names the unknown queue "${queue}"`);
    }
  }
}
