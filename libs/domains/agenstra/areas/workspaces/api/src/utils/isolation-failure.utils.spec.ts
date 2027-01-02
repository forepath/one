import { describeIsolationFailure } from './isolation-failure.utils';

describe('describeIsolationFailure', () => {
  const code = 'E_ISOLATION_RUNTIME_FAILED';

  it('passes on the code and the level, but nothing else', () => {
    expect(describeIsolationFailure({ code, isolationLevel: 'sandboxed', secret: 'x' }, 'no runtime')).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: 'no runtime',
      code,
      isolationLevel: 'sandboxed',
    });
  });

  it('leaves out a level that does not exist', () => {
    expect(describeIsolationFailure({ code, isolationLevel: 'gvisor' }, 'm')).not.toHaveProperty('isolationLevel');
  });

  it.each([null, 'text', {}, { code: 'OTHER' }])('has nothing to say about %j', (data) => {
    expect(describeIsolationFailure(data, 'm')).toBeNull();
  });
});
