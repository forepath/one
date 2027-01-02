import { adminDocumentErrorMessage, documentSigningErrorMessage } from './request-errors.utils';

describe('request errors', () => {
  it('shows the message of the server', () => {
    expect(adminDocumentErrorMessage({ error: { message: 'x' } })).toBe('x');
    expect(adminDocumentErrorMessage({ error: { message: ['a', 'b'] } })).toBe('a, b');
    expect(documentSigningErrorMessage({ error: { message: 'x' } })).toBe('x');
    expect(documentSigningErrorMessage({ error: { message: ['a', 'b'] } })).toBe('a b');
  });

  it.each([adminDocumentErrorMessage, documentSigningErrorMessage])('reads other errors', (read) => {
    expect(read(new Error('boom'))).toBe('boom');
    expect(read('plain')).toBe('plain');
    expect(read(null)).not.toBe('');
  });
});
