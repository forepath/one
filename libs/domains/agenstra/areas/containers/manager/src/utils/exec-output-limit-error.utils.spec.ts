import { ExecOutputLimitError } from './exec-output-limit-error.utils';

describe('ExecOutputLimitError', () => {
  it('names the limit', () => {
    expect(new ExecOutputLimitError(10)).toMatchObject({
      name: 'ExecOutputLimitError',
      maxOutputBytes: 10,
      message: 'Command output exceeded the limit of 10 bytes',
    });
  });
});
