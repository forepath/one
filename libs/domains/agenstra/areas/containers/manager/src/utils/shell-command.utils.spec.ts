import { describeCommandForLog, parseShellCommand, truncateForLog } from './shell-command.utils';

describe('commands', () => {
  it.each([
    ["git clone 'https://url' /app", ['git', 'clone', 'https://url', '/app']],
    ['echo "hello world"', ['echo', 'hello world']],
    ['ls -la /tmp\\ with\\ spaces', ['ls', '-la', '/tmp with spaces']],
    ['echo "a \\"b\\""', ['echo', 'a "b"']],
    ['  spaced   out ', ['spaced', 'out']],
  ])('%s is split like in a shell', (command, expected) => {
    expect(parseShellCommand(command)).toEqual(expected);
  });

  it('never show their arguments in the log', () => {
    expect(describeCommandForLog(['sh', '-c', 'echo secret'])).toBe('sh (2 args)');
    expect(describeCommandForLog('git clone https://token@host')).toBe('git (2 args)');
    expect(describeCommandForLog('ls')).toBe('ls (0 args)');
  });

  it('have their output cut in the log', () => {
    expect(truncateForLog(undefined)).toBe('');
    expect(truncateForLog('short')).toBe('short');
    expect(truncateForLog('x'.repeat(501))).toBe(`${'x'.repeat(500)}... (truncated)`);
  });
});
