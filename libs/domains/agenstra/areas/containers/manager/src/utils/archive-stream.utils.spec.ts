import { PassThrough, Readable } from 'stream';

import { readStreamWithLimit } from './archive-stream.utils';

describe('readStreamWithLimit', () => {
  it('reads all pieces, bytes and text', async () => {
    await expect(readStreamWithLimit(Readable.from([Buffer.from('ab'), 'cd']), 4)).resolves.toEqual(
      Buffer.from('abcd'),
    );
  });

  it('stops a stream that is too long', async () => {
    const stream = new PassThrough();
    const result = readStreamWithLimit(stream, 3);

    stream.write('abcd');

    await expect(result).rejects.toThrow('Archive exceeds 3 bytes');
    expect(stream.destroyed).toBe(true);
  });

  it('passes on errors', async () => {
    const stream = new PassThrough();
    const result = readStreamWithLimit(stream, 3);

    stream.destroy(new Error('gone'));

    await expect(result).rejects.toThrow('gone');
  });
});
