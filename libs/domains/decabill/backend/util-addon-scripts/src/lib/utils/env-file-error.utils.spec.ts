import { EnvFileError } from './env-file-error.utils';

describe('EnvFileError', () => {
  it('is told apart from other errors', () => {
    expect(new EnvFileError('Invalid variable name in .env: 1A')).toBeInstanceOf(Error);
    expect(new Error('other')).not.toBeInstanceOf(EnvFileError);
  });
});
