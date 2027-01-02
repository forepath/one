import { parseEnvFile } from './env-file.utils';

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
});
