/** Max characters of raw git output kept in log lines. */
export const GIT_ERROR_LOG_MAX_LENGTH = 1000;

interface KnownGitError {
  pattern: RegExp;
  message: string;
}

/**
 * Git failures the user can act on. Everything else is reported with a generic message so raw stderr
 * (remote URLs, absolute paths, hook output) never reaches API clients.
 */
const KNOWN_GIT_ERRORS: KnownGitError[] = [
  {
    pattern: /CONFLICT|could not apply|Resolve all conflicts|needs merge|unmerged files|fix conflicts/i,
    message: 'the operation stopped because of merge conflicts. Resolve the conflicts and continue',
  },
  {
    pattern: /would be overwritten|commit your changes or stash them|You have unstaged changes|cannot rebase/i,
    message: 'local changes would be overwritten. Commit or stash them first',
  },
  {
    pattern: /nothing to commit|no changes added to commit/i,
    message: 'there is nothing to commit',
  },
  {
    pattern: /already exists/i,
    message: 'a branch with this name already exists',
  },
  {
    pattern: /rebase in progress|rebase-merge|rebase-apply|merge in progress|MERGE_HEAD exists/i,
    message: 'another rebase or merge is in progress. Finish or abort it first',
  },
  {
    pattern: /\[rejected\]|non-fast-forward|fetch first|stale info/i,
    message: 'the remote rejected the update. Pull or fetch first',
  },
  {
    pattern:
      /did not match any|invalid reference|not a valid object name|unknown revision|couldn't find remote ref|invalid upstream|not a valid branch name|branch '.*' not found/i,
    message: 'the branch or revision does not exist',
  },
  {
    pattern:
      /Could not resolve host|Connection timed out|Connection refused|unable to access|Could not read from remote/i,
    message: 'the remote repository could not be reached',
  },
];

/**
 * Builds the client-facing message for a failed git operation: a curated explanation for known, user-actionable
 * git errors (merge conflicts, local changes, missing refs, …) or just the generic action otherwise.
 *
 * @param action - Prefix such as `Failed to rebase`
 * @param rawMessage - Raw error message / stderr (never echoed to the client)
 */
export function toGitClientErrorMessage(action: string, rawMessage: string | undefined): string {
  const raw = rawMessage ?? '';
  const known = KNOWN_GIT_ERRORS.find((entry) => entry.pattern.test(raw));

  return known ? `${action}: ${known.message}` : action;
}

/**
 * Sanitizes raw git output for logs: strips credentials embedded in URLs and truncates long output.
 */
export function sanitizeGitErrorForLog(rawMessage: string | undefined): string {
  // Bounded scheme length keeps the scan linear on long non-URL output (an unbounded `[a-z0-9+.-]*` is quadratic).
  const redacted = (rawMessage ?? '').replace(/([a-z][a-z0-9+.-]{0,31}:\/\/)[^/@\s]+@/gi, '$1REDACTED@');

  return redacted.length > GIT_ERROR_LOG_MAX_LENGTH
    ? `${redacted.slice(0, GIT_ERROR_LOG_MAX_LENGTH)}... (truncated)`
    : redacted;
}
