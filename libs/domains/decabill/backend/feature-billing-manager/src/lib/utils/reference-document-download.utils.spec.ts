import { sendReferenceDocument } from './reference-document-download.utils';

describe('sendReferenceDocument', () => {
  it('sends the file as a download', () => {
    const setHeader = jest.fn();

    sendReferenceDocument({ setHeader } as never, {
      meta: { contentType: 'application/pdf', fileName: 'note.pdf' } as never,
      buffer: Buffer.from('PDF'),
    });

    const headers = Object.fromEntries(setHeader.mock.calls);

    expect(headers).toMatchObject({
      'Content-Type': 'application/pdf',
      'X-Content-Type-Options': 'nosniff',
      'Content-Length': '3',
    });
    expect(headers['Content-Disposition']).toMatch(/^attachment; filename="note\.pdf"/);
  });
});
