import { SwarmOperationError } from './swarm-operation-error.utils';

describe('SwarmOperationError', () => {
  it('has a code beside the text', () => {
    expect(new SwarmOperationError('step_failed', 'The step failed')).toMatchObject({
      code: 'step_failed',
      message: 'The step failed',
    });
  });
});
