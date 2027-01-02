import { checkFiles, isAcceptedFile } from './file-check.utils';

const file = (name: string, type = '', size = 1): File => ({ name, type, size }) as File;

describe('file checks', () => {
  it.each([
    ['a.pdf', 'application/pdf', 'application/pdf,.pdf', true],
    ['a.PDF', '', '.pdf', true],
    ['a.png', 'image/png', 'image/*', true],
    ['a.txt', 'text/plain', 'image/*, .pdf', false],
    ['a.gpx', 'application/octet-stream', 'application/gpx+xml,.gpx', true],
    ['scan', '', '.pdf', true],
    ['a.exe', 'application/x-msdownload', '', true],
  ])('%s with type "%s" for "%s": %s', (name, type, accept, expected) => {
    expect(isAcceptedFile(file(name, type), accept)).toBe(expected);
  });

  it('gives the reason for each file that cannot be used', () => {
    const files = [file('1.pdf'), file('2.txt', 'text/plain'), file('3.pdf', '', 11), file('4.pdf')];
    const { accepted, rejected } = checkFiles(files, { accept: '.pdf', maxBytes: 10, maxFiles: 1 });

    expect(accepted.map(({ name }) => name)).toEqual(['1.pdf']);
    expect(rejected.map(({ file: { name }, reason }) => `${name} ${reason}`)).toEqual([
      '2.txt type',
      '3.pdf size',
      '4.pdf count',
    ]);
  });

  it('has no limits without values', () => {
    const files = [file('1', '', 9e9), file('2')];

    expect(checkFiles(files, { accept: '', maxBytes: null, maxFiles: null })).toEqual({
      accepted: files,
      rejected: [],
    });
  });
});
