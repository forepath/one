import { NOW } from '../testing/alert-fixtures.testing';

import { AlertEvaluationJob } from './alert-evaluation.job';

describe('AlertEvaluationJob', () => {
  it('checks the tenant at the time of the run', async () => {
    const evaluateTenant = jest.fn();

    await new AlertEvaluationJob({ evaluateTenant } as never).run({ now: NOW } as never);
    expect(evaluateTenant).toHaveBeenCalledWith(NOW);
  });
});
