import {
  assertValidEnvironmentVariableName,
  parseDockerEnvList,
  parseEnvironmentFile,
  serializeEnvironmentFile,
  toDockerEnvList,
} from './agent-environment-file.utils';

describe('agent-environment-file.utils', () => {
  describe('assertValidEnvironmentVariableName', () => {
    it.each(['FOO', 'foo_bar', 'my-var', 'A1', '_X', 'a.b'])('accepts %s', (name) => {
      expect(() => assertValidEnvironmentVariableName(name)).not.toThrow();
    });

    it.each(['', 'A=B', 'A\0B', '-i', '-S', 'BASH_FUNC_runuser%%', 'BASH_FUNC_x()', '1ABC', 'A B', 'A\nB'])(
      'rejects %p',
      (name) => {
        expect(() => assertValidEnvironmentVariableName(name)).toThrow('Invalid environment variable name');
      },
    );
  });

  describe('serializeEnvironmentFile / parseEnvironmentFile', () => {
    it('round-trips values with spaces, quotes, newlines, equals signs and shell metacharacters', () => {
      const env = {
        PLAIN: 'value',
        SPACES: 'hello world',
        QUOTES: `"double" 'single'`,
        MULTILINE: 'line1\nline2\r\n\tline3',
        EQUALS: 'a=b=c',
        SHELL: '$(touch /tmp/pwned); `id`; ${HOME}',
        EMPTY: '',
        UNICODE: 'grüße ✓',
      };
      const parsed = parseEnvironmentFile(serializeEnvironmentFile(env));

      expect(parsed).toEqual(env);
    });

    it('serializes NUL-terminated entries in sorted key order', () => {
      expect(serializeEnvironmentFile({ B: '2', A: '1' }).toString('utf-8')).toBe('A=1\0B=2\0');
    });

    it('rejects NUL characters in values', () => {
      expect(() => serializeEnvironmentFile({ A: 'x\0y' })).toThrow('must not contain NUL');
    });

    it('rejects invalid keys', () => {
      expect(() => serializeEnvironmentFile({ '-i': 'x' })).toThrow('Invalid environment variable name');
    });

    it('ignores malformed entries when parsing', () => {
      expect(parseEnvironmentFile('=nokey\0NOVALUE\0-u=x\0OK=1\0\0')).toEqual({ OK: '1' });
    });

    it('returns an empty map for an empty file', () => {
      expect(parseEnvironmentFile(Buffer.alloc(0))).toEqual({});
    });
  });

  describe('docker env list helpers', () => {
    it('converts maps to Docker env strings and back', () => {
      const env = { A: '1', B: 'x=y', C: '' };

      expect(parseDockerEnvList(toDockerEnvList(env))).toEqual(env);
    });

    it('handles missing env lists', () => {
      expect(parseDockerEnvList(undefined)).toEqual({});
      expect(parseDockerEnvList(null)).toEqual({});
    });
  });
});
