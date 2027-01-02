import { PDFJS_WORKER_SRC } from '../../constants/document-editor.constants';

import { PdfPagesFacade } from './pdf-pages.facade';

const opened = { numPages: 1 };
const getDocument = jest.fn((_options: { data: Uint8Array; isEvalSupported: boolean; enableXfa: boolean }) => ({
  promise: Promise.resolve(opened),
}));
const workerOptions = { workerSrc: '' };

jest.mock('pdfjs-dist', () => ({
  get getDocument() {
    return getDocument;
  },
  get GlobalWorkerOptions() {
    return workerOptions;
  },
}));

describe('PdfPagesFacade', () => {
  it('opens a copy of the bytes, without scripts and forms', async () => {
    const bytes = new Uint8Array([1, 2, 3]);

    await expect(new PdfPagesFacade().open(bytes)).resolves.toBe(opened);

    const [options] = getDocument.mock.calls[0];

    expect(options).toMatchObject({ isEvalSupported: false, enableXfa: false });
    expect(Array.from(options.data)).toEqual([1, 2, 3]);
    expect(options.data).not.toBe(bytes);
    expect(workerOptions.workerSrc).toBe(PDFJS_WORKER_SRC);
  });

  it('keeps the buffer of the caller', async () => {
    const buffer = new Uint8Array([4, 5]).buffer;

    await new PdfPagesFacade().open(buffer);

    const options = getDocument.mock.calls[getDocument.mock.calls.length - 1][0];

    expect(options.data.buffer).not.toBe(buffer);
    expect(Array.from(options.data)).toEqual([4, 5]);
  });
});
