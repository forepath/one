import { IsolationResolutionError } from './isolation-resolution-error.utils';

describe('IsolationResolutionError', () => {
  it('has a code besides its message', () => {
    const error = new IsolationResolutionError('level-unavailable', 'not here');

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ code: 'level-unavailable', message: 'not here' });
  });
});
