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

  it('treats invalid patterns as not matching', () => {
    expect(matchPatternWithTimeout('(', 'x')).toBe(false);
  });
});
