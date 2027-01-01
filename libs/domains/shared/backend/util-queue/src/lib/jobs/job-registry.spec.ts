import { defineJob } from './job-definition';
import { JobRegistry } from './job-registry';

class Runner {
  async run(): Promise<void> {
    return undefined;
  }
}

const queues = [{ name: 'schedule' }, { name: 'emails' }];
const job = (name: string, options = {}) =>
  defineJob({ name, queue: 'emails', run: Runner, timeout: '1m', ...options });

describe('JobRegistry', () => {
  it('knows finders and runners by their name', () => {
    const registry = new JobRegistry(queues, [job('a', { per: 'tenant', schedule: { every: '1m' } }), job('b')]);

    expect(registry.names()).toEqual(['a.unit', 'a.coordinator', 'b.unit']);
    expect(registry.find('a.coordinator')?.kind).toBe('find');
    expect(registry.find('b.unit')?.kind).toBe('run');
    expect(registry.find('b.coordinator')).toBeUndefined();
    expect(registry.scheduled().map(({ name }) => name)).toEqual(['a']);
  });

  it('reports duplicates and unknown queues', () => {
    expect(() => new JobRegistry(queues, [job('a'), job('a')])).toThrow('"a.unit" is defined twice');
    expect(() => new JobRegistry(queues, [job('a', { queue: 'other' })])).toThrow('unknown queue "other"');
    expect(
      () => new JobRegistry([{ name: 'emails' }], [job('a', { per: 'tenant', schedule: { every: '1m' } })]),
    ).toThrow('unknown queue "schedule"');
    expect(
      () =>
        new JobRegistry(queues, [
          job('a', { schedule: { every: '1m', id: 'same' } }),
          job('b', { schedule: { every: '1m', id: 'same' } }),
        ]),
    ).toThrow('"coordinator.same" is defined twice');
  });
});
