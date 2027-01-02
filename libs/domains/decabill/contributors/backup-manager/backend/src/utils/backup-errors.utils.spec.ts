import { backupConflict, errorMessage, failTargetField } from './backup-errors.utils';

describe('errors', () => {
  it('carry a code that consoles translate', () => {
    expect(backupConflict('target_in_use', 'x').getResponse()).toEqual({
      statusCode: 409,
      error: 'Conflict',
      code: 'target_in_use',
      message: 'x',
    });
    expect(() => failTargetField('host', 'Invalid host')).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({ code: 'invalid_target', field: 'host', message: 'Invalid host' }),
      }),
    );
  });

  it('give a text for the log', () => {
    expect(errorMessage(new Error('a'))).toBe('a');
    expect(errorMessage('b')).toBe('b');
  });
});
