import { createContext, Script } from 'node:vm';

/** Upper bound for one template pattern test (patterns come from repositories and run against customer input). */
export const APP_STORE_PATTERN_TIMEOUT_MS = 50;
/** The limit is wall-clock time: on a busy server an ordinary test may need a second, longer try. */
export const APP_STORE_PATTERN_RETRY_TIMEOUT_MS = 250;

const MAX_SLOW_PATTERNS = 1_000;
/** Patterns that ran out of time twice; they get no second try again, so they cannot block the event loop for long. */
const slowPatterns = new Set<string>();
const sandbox = createContext(Object.create(null) as Record<string, unknown>);
const testScript = new Script('new RegExp(pattern).test(value) === true');

/**
 * Tests `value` against a template pattern with a time limit: a pattern with catastrophic backtracking is stopped
 * (the value counts as not matching) instead of blocking the event loop for every tenant.
 */
export function matchPatternWithTimeout(
  pattern: string,
  value: string,
  timeoutMs = APP_STORE_PATTERN_TIMEOUT_MS,
  retryTimeoutMs = APP_STORE_PATTERN_RETRY_TIMEOUT_MS,
): boolean {
  const first = test(pattern, value, timeoutMs);

  if (first !== 'timeout') return first;

  if (slowPatterns.has(pattern)) return false;

  const second = test(pattern, value, retryTimeoutMs);

  if (second !== 'timeout') return second;

  if (slowPatterns.size >= MAX_SLOW_PATTERNS) slowPatterns.clear();

  slowPatterns.add(pattern);

  return false;
}

function test(pattern: string, value: string, timeoutMs: number): boolean | 'timeout' {
  sandbox['pattern'] = pattern;
  sandbox['value'] = value;

  try {
    return testScript.runInContext(sandbox, { timeout: timeoutMs }) === true;
  } catch (error: unknown) {
    return (error as { code?: unknown } | null)?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT' ? 'timeout' : false;
  } finally {
    sandbox['pattern'] = undefined;
    sandbox['value'] = undefined;
  }
}
