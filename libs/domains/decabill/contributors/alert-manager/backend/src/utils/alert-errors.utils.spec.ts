import { alertBadRequest, alertConflict } from './alert-errors.utils';

describe('errors with a code', () => {
  it('tell the console what to show', () => {
    expect(alertConflict('code_limit', 'Too many')).toMatchObject({
      status: 409,
      response: { statusCode: 409, error: 'Conflict', code: 'code_limit', message: 'Too many' },
    });
    expect(alertBadRequest('code_invalid', 'Wrong')).toMatchObject({
      status: 400,
      response: { statusCode: 400, error: 'Bad Request', code: 'code_invalid', message: 'Wrong' },
    });
  });
});
