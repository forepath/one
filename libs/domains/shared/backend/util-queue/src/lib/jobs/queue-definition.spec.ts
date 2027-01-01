import { defineQueues, queueConcurrencySetting, readQueueConcurrency, selectWorkerQueues } from './queue-definition';

describe('queue definitions', () => {
  const queues = defineQueues([
    { name: 'emails', concurrency: 5 },
    { name: 'agent-runs', concurrency: 10 },
    { name: 'own' },
  ]);

  it.each([
    [[{ name: 'Emails' }], 'Invalid queue name'],
    [[{ name: 'a:b' }], 'Invalid queue name'],
    [[{ name: 'schedules' }], 'reserved'],
    [[{ name: 'a' }, { name: 'a' }], 'defined twice'],
    [[{ name: 'a', concurrency: 0 }], 'at least 1'],
  ])('rejects %j', (wrong, message) => {
    expect(() => defineQueues(wrong)).toThrow(message);
  });

  it('prefers the own setting, then the starting value, then the general setting', () => {
    expect(queueConcurrencySetting('agent-runs')).toBe('QUEUE_WORKER_CONCURRENCY_AGENT_RUNS');
    expect(readQueueConcurrency(queues[1], { QUEUE_WORKER_CONCURRENCY_AGENT_RUNS: '3' })).toBe(3);
    expect(readQueueConcurrency(queues[1], { QUEUE_WORKER_CONCURRENCY: '7' })).toBe(10);
    expect(readQueueConcurrency(queues[2], { QUEUE_WORKER_CONCURRENCY: '7' })).toBe(7);
    expect(readQueueConcurrency(queues[2], {})).toBe(5);
  });

  it.each(['', '0', '-1', '2.5', 'many'])('ignores the unusable setting %p', (raw) => {
    expect(readQueueConcurrency(queues[0], { QUEUE_WORKER_CONCURRENCY_EMAILS: raw })).toBe(5);
  });

  it('serves all queues, or only the listed ones', () => {
    expect(selectWorkerQueues(queues, {})).toHaveLength(3);
    expect(selectWorkerQueues(queues, { QUEUE_WORKER_QUEUES: ' , ' })).toHaveLength(3);
    expect(selectWorkerQueues(queues, { QUEUE_WORKER_QUEUES: 'own, emails' }).map((q) => q.name)).toEqual([
      'emails',
      'own',
    ]);
    expect(() => selectWorkerQueues(queues, { QUEUE_WORKER_QUEUES: 'email' })).toThrow('unknown queues: email');
  });
});
