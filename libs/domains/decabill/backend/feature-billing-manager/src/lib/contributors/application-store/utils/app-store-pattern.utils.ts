import { createContext, Script } from 'node:vm';

/** Upper bound for one template pattern test (patterns come from repositories and run against customer input). */
export const APP_STORE_PATTERN_TIMEOUT_MS = 50;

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
): boolean {
  sandbox['pattern'] = pattern;
  sandbox['value'] = value;

  try {
    return testScript.runInContext(sandbox, { timeout: timeoutMs }) === true;
  } catch {
    return false;
  } finally {
    sandbox['pattern'] = undefined;
    sandbox['value'] = undefined;
  }
}
