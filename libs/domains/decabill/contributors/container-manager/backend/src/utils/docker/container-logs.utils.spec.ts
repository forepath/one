import { clipLogOutput } from './container-logs.utils';

describe('container-logs.utils', () => {
  it('cuts long logs at a line break', () => {
    expect(clipLogOutput('a\r\nb\n')).toEqual({ lines: ['a', 'b'], truncated: false });

    const clipped = clipLogOutput(`${'x'.repeat(300_000)}\nlast\n`);

    expect(clipped).toEqual({ lines: ['last'], truncated: true });
  });
});
