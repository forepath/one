import { createTestOverview, createTestQueue } from '../testing/queues.testing';

import { findProblems } from './queue-problems.utils';

describe('findProblems', () => {
  it('finds nothing while loading and while everything runs', () => {
    const nothing = { isSchedulerMissing: false, queuesWithoutWorker: [] };

    expect(findProblems(null)).toEqual(nothing);
    expect(findProblems(createTestOverview())).toEqual(nothing);
  });

  it('names a missing scheduler and queues that nobody serves', () => {
    const queues = [createTestQueue(), createTestQueue({ name: 'emails', workers: 0 })];

    expect(findProblems(createTestOverview({ isSchedulerRunning: false, queues }))).toEqual({
      isSchedulerMissing: true,
      queuesWithoutWorker: ['emails'],
    });
  });

  it('only counts an old queue while it still has waiting jobs', () => {
    const counts = { waiting: 0, active: 0, delayed: 0, failed: 0, completed: 0 };
    const old = createTestQueue({ name: 'old', workers: 0, isLegacy: true, counts });

    expect(findProblems(createTestOverview({ queues: [old] })).queuesWithoutWorker).toEqual([]);
    expect(
      findProblems(createTestOverview({ queues: [{ ...old, counts: { ...counts, waiting: 1 } }] })).queuesWithoutWorker,
    ).toEqual(['old']);
  });
});
