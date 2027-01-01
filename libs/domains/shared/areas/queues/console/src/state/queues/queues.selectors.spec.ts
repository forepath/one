import { createTestOverview } from '../../testing/queues.testing';

import { INITIAL_QUEUES_STATE } from './queues.reducer';
import { selectJobQuery, selectOverview, selectProblems } from './queues.selectors';

describe('selectors of the queues', () => {
  it('reads the state and derives the problems from the overview', () => {
    const overview = createTestOverview({ isSchedulerRunning: false });
    const query = { queue: 'billing', state: null, name: '', limit: 50, offset: 0 };
    const state = { queues: { ...INITIAL_QUEUES_STATE, overview, query } };

    expect(selectOverview(state)).toBe(overview);
    expect(selectJobQuery(state)).toBe(query);
    expect(selectProblems(state).isSchedulerMissing).toBe(true);
  });
});
