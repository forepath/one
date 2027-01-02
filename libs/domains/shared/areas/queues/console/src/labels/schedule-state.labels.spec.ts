import { createTestSchedule } from '../testing/queues.testing';

import { scheduleStateLabel } from './schedule-state.labels';

describe('scheduleStateLabel', () => {
  it('tells how the last run of a schedule ended', () => {
    const lastRun = { startedAt: '', finishedAt: '', result: 'failed' as const, error: 'x' };

    expect(scheduleStateLabel(createTestSchedule()).label).toBe('Has not run yet');
    expect(scheduleStateLabel(createTestSchedule({ lastRun })).tone).toBe('danger');
    expect(scheduleStateLabel(createTestSchedule({ lastRun: { ...lastRun, result: 'completed' } })).tone).toBe(
      'success',
    );
    expect(scheduleStateLabel(createTestSchedule({ isEnabled: false, lastRun })).label).toBe('Switched off');
  });
});
