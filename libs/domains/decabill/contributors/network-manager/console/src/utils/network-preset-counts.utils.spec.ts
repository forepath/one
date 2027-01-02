import { presetServiceCount } from './network-preset-counts.utils';

describe('presetServiceCount', () => {
  it('counts services in every state', () => {
    const assignmentCounts = { pending: 1, sync: 2, update_available: 3, failed: 4 };

    expect(presetServiceCount({ assignmentCounts })).toBe(10);
  });
});
