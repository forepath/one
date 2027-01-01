import { createTestQueue } from '../testing/queues.testing';

import { queueStateLabel } from './queue-state.labels';

describe('queueStateLabel', () => {
  it('puts a missing worker before failed jobs', () => {
    const counts = { waiting: 0, active: 0, delayed: 0, failed: 2, completed: 0 };

    expect(queueStateLabel(createTestQueue({ workers: 0, counts })).tone).toBe('danger');
    expect(queueStateLabel(createTestQueue({ counts })).tone).toBe('warning');
    expect(queueStateLabel(createTestQueue({ workers: 0, counts, isLegacy: true })).icon).toBe('archive');
    expect(queueStateLabel(createTestQueue()).tone).toBe('success');
  });
});
