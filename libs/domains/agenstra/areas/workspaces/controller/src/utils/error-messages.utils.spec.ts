import { redactErrorMessage } from './error-messages.utils';

describe('redactErrorMessage', () => {
  it('redacts credentials from failure messages', () => {
    expect(redactErrorMessage('clone https://user:secret@git.example.org/repo.git failed; token=abc123')).toBe(
      'clone https://***@git.example.org/repo.git failed; token=***',
    );
    expect(redactErrorMessage('fetch https://u:pa/ss@host/x with Authorization: Bearer abc.def')).toBe(
      'fetch https://***@host/x with Authorization: Bearer ***',
    );
    expect(redactErrorMessage('x'.repeat(1000))).toHaveLength(300);
  });
});
