import { sendReferenceDocument } from './reference-download.utils';

describe('sendReferenceDocument', () => {
  const headersOf = (contentType: string): Record<string, string> => {
    const headers: Record<string, string> = {};
    const response = { setHeader: (name: string, value: string) => (headers[name] = value) };

    sendReferenceDocument(response as never, {
      meta: { contentType, fileName: 'po.pdf' } as never,
      buffer: Buffer.from('abc'),
    });

    return headers;
  };

  it('always sends a download that the browser does not interpret', () => {
    expect(headersOf('application/pdf')).toMatchObject({
      'X-Content-Type-Options': 'nosniff',
      'Content-Length': '3',
      'Content-Disposition': expect.stringMatching(/^attachment; .*po\.pdf/),
    });
    expect(headersOf('text/html')['Content-Type']).toBe('application/octet-stream');
  });
});
