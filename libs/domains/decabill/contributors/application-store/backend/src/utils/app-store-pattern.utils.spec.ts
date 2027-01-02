import { Script } from 'node:vm';

import { matchPatternWithTimeout } from './app-store-pattern.utils';

describe('matchPatternWithTimeout', () => {
  it('matches and rejects ordinary patterns', () => {
    expect(matchPatternWithTimeout('^(?:[a-z]+(-[a-z]+)*)$', 'my-app')).toBe(true);
    expect(matchPatternWithTimeout('^(?:[a-z]+(-[a-z]+)*)$', 'My App')).toBe(false);
  });

  it('stops catastrophic backtracking and treats the value as not matching', () => {
    const started = Date.now();

    expect(matchPatternWithTimeout('^(?:(a+)+)$', `${'a'.repeat(40)}!`, 50)).toBe(false);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('tries again when the first test ran out of time, e.g. on a busy server', () => {
    // Needs far more than 1 ms and far less than 5 s.
    const pattern = '^(?:(b+)+)$';
    const value = `${'b'.repeat(22)}!`;
    const run = jest.spyOn(Script.prototype, 'runInContext');

    try {
      expect(matchPatternWithTimeout(`${pattern}|!$`, value, 1, 5_000)).toBe(true);
      expect(run).toHaveBeenCalledTimes(2);
    } finally {
      run.mockRestore();
    }
  });

  it('gives a pattern that never ends no second try the next time', () => {
    const pattern = '^(?:(c+)+)$';
    const value = `${'c'.repeat(40)}!`;
    const run = jest.spyOn(Script.prototype, 'runInContext');

    try {
      expect(matchPatternWithTimeout(pattern, value, 20, 40)).toBe(false);
      expect(matchPatternWithTimeout(pattern, value, 20, 40)).toBe(false);
      expect(run).toHaveBeenCalledTimes(3);
    } finally {
      run.mockRestore();
    }
  });

  it('treats invalid patterns as not matching', () => {
    expect(matchPatternWithTimeout('(', 'x')).toBe(false);
  });
});
