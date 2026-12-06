const MAX_GIT_REF_LENGTH = 255;

/**
 * Conservative git ref name check for values that end up on a git command line (branch, base branch, tag).
 *
 * Allows letters, digits and `/ _ . -`, rejects everything `git check-ref-format` rejects that matters for safety
 * (`..`, `@{`, trailing `.lock` / `/` / `.`, empty segments) and, in addition, a leading `-` so a ref can never be
 * parsed as an option. `HEAD` is allowed.
 */
export function isSafeGitRef(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }

  if (value.length === 0 || value.length > MAX_GIT_REF_LENGTH) {
    return false;
  }

  if (!/^[A-Za-z0-9/_.-]+$/.test(value)) {
    return false;
  }

  if (value.startsWith('-') || value.startsWith('/') || value.startsWith('.')) {
    return false;
  }

  if (value.endsWith('/') || value.endsWith('.') || value.endsWith('.lock')) {
    return false;
  }

  if (value.includes('..') || value.includes('//') || value.includes('/.') || value.includes('@{')) {
    return false;
  }

  return true;
}
