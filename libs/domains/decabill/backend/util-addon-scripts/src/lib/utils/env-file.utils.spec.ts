import { EnvFileError } from './env-file-error.utils';
import { parseEnvFile } from './env-file.utils';

function elapsed(work: () => unknown): number {
  const start = performance.now();

  work();

  return performance.now() - start;
}

describe('env-file.utils', () => {
  it('reads variables as Compose does', () => {
    expect(
      parseEnvFile(
        [
          '# comment',
          'A=1',
          'export B = two words # comment',
          `C='it # stays'`,
          'D="a\\nb \\$x" # comment',
          'E=a#b',
          'NOTHING',
          'A=2',
        ].join('\r\n'),
      ),
    ).toEqual([
      ['A', '2'],
      ['B', 'two words'],
      ['C', 'it # stays'],
      ['D', 'a\nb $x'],
      ['E', 'a#b'],
    ]);
  });

  it('refuses names that the shell or Docker use themselves', () => {
    expect(() => parseEnvFile('1A=x')).toThrow('Invalid variable name');

    for (const name of ['PATH', 'LD_PRELOAD', 'DOCKER_HOST', '_dcb_file']) {
      expect(() => parseEnvFile(`${name}=x`)).toThrow('cannot be set');
    }
  });

  it.each([
    ['backslashes in an open quote', `A="${'\\'.repeat(61)}`],
    ['many backslashes', `A="${'\\'.repeat(65_535)}`],
    ['escaped quotes', `A="${'\\"'.repeat(30_000)}`],
    ['single quotes', `A='${'\\'.repeat(65_535)}`],
    ['64 KiB of spaces', `A=x${' '.repeat(65_536)}y`],
    ['spaces behind a quote', `A="x"${' '.repeat(65_536)}y`],
    ['hashes', `A=x${'#'.repeat(65_536)}`],
    ['spaces behind export', `export${' '.repeat(65_536)}A=1`],
  ])('reads a hostile .env value in linear time: %s', (_name, text) => {
    expect(elapsed(() => parseEnvFile(text))).toBeLessThan(50);
  });

  it('keeps the meaning of quotes, escapes and comments', () => {
    const value = (raw: string) => parseEnvFile(`A=${raw}`)[0]?.[1];

    expect(value('"a \\"b\\" $c" # x')).toBe('a "b" $c');
    expect(value('"a\\\\"')).toBe('a\\');
    expect(value('"\\d"')).toBe('\\d');
    expect(value("'it\\'s'")).toBe("it\\'s");
    expect(value('"open')).toBe('"open');
    expect(value('"a"b # c')).toBe('"a"b');
    expect(value('a#b')).toBe('a#b');
    expect(value('""')).toBe('');
  });

  it('reads .env files and refuses names that would break the deploy', () => {
    expect(
      parseEnvFile(`# c\nA=1\nexport B = two words # note\nC="x\\ny" # z\nD='a # b \\n'\nE=\nF=a=b\nA=2\nG\n`),
    ).toEqual([
      ['A', '2'],
      ['B', 'two words'],
      ['C', 'x\ny'],
      ['D', 'a # b \\n'],
      ['E', ''],
      ['F', 'a=b'],
    ]);
    expect(() => parseEnvFile('1A=2')).toThrow('Invalid variable name');
    expect(() => parseEnvFile('PATH=/x')).toThrow('cannot be set');
    expect(() => parseEnvFile('DOCKER_HOST=x')).toThrow('cannot be set');
    expect(() => parseEnvFile('_dcb_file=x')).toThrow('cannot be set');
  });

  it('says that the file is the problem', () => {
    expect(() => parseEnvFile('PATH=/x')).toThrow(EnvFileError);
  });
});
