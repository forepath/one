const append = jest.fn();
let failure: Error | undefined;

jest.mock('archiver', () => ({
  ZipArchive: jest.fn().mockImplementation(() => {
    const listeners: Record<string, (error: Error) => void> = {};
    let destination: NodeJS.WritableStream;

    return {
      append,
      on: (name: string, listener: (error: Error) => void) => (listeners[name] = listener),
      pipe: (stream: NodeJS.WritableStream) => (destination = stream),
      finalize: async () => {
        if (failure) listeners['error'](failure);
        else destination.end(Buffer.from('PK'));
      },
    };
  }),
}));

import { createZip } from './zip.utils';

describe('createZip', () => {
  const content = Buffer.from('x');

  it('packs all files', async () => {
    await expect(createZip([{ name: 'sub/a.pdf', content }])).resolves.toEqual(Buffer.from('PK'));
    expect(append).toHaveBeenCalledWith(content, { name: 'sub/a.pdf' });
  });

  it('fails when the archive fails', async () => {
    failure = new Error('disk full');

    await expect(createZip([])).rejects.toThrow('disk full');
  });
});
