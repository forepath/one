import { GIT_ERROR_LOG_MAX_LENGTH, sanitizeGitErrorForLog, toGitClientErrorMessage } from './git-client-error.utils';

describe('git client error utils', () => {
  it('hides raw git output behind the generic action', () => {
    expect(
      toGitClientErrorMessage('Failed to fetch', "fatal: '/opt/agents/other' does not appear to be a git repository"),
    ).toBe('Failed to fetch');
    expect(toGitClientErrorMessage('Failed to commit', 'error: hook /app/.git/hooks/pre-commit leaked a secret')).toBe(
      'Failed to commit',
    );
    expect(toGitClientErrorMessage('Failed to commit', undefined)).toBe('Failed to commit');
  });

  it.each([
    ['CONFLICT (content): Merge conflict in a.ts', 'merge conflicts'],
    ['error: Your local changes to the following files would be overwritten by checkout', 'local changes'],
    ['nothing to commit, working tree clean', 'nothing to commit'],
    ["fatal: a branch named 'x' already exists", 'already exists'],
    [' ! [rejected]        main -> main (non-fast-forward)', 'remote rejected'],
    ["error: pathspec 'nope' did not match any file(s) known to git", 'does not exist'],
    ['fatal: Could not resolve host: github.com', 'could not be reached'],
  ])('keeps the user-actionable error %p readable', (raw, expected) => {
    const message = toGitClientErrorMessage('Failed to do it', raw);

    expect(message.startsWith('Failed to do it: ')).toBe(true);
    expect(message).toContain(expected);
    expect(message).not.toContain(raw);
  });

  it('redacts URL credentials and truncates log output', () => {
    expect(sanitizeGitErrorForLog("fatal: unable to access 'https://user:tok3n@github.com/a.git/'")).toBe(
      "fatal: unable to access 'https://REDACTED@github.com/a.git/'",
    );

    expect(sanitizeGitErrorForLog('remote: git+ssh://deploy:s3cret@host/repo')).toBe(
      'remote: git+ssh://REDACTED@host/repo',
    );

    const long = sanitizeGitErrorForLog('x'.repeat(GIT_ERROR_LOG_MAX_LENGTH + 50));

    expect(long).toHaveLength(GIT_ERROR_LOG_MAX_LENGTH + '... (truncated)'.length);
    expect(sanitizeGitErrorForLog(undefined)).toBe('');
  });
});
