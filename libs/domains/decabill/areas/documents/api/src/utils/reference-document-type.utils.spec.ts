import { findReferenceDocumentType } from './reference-document-type.utils';

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values);
const text = (value: string): Uint8Array => Uint8Array.from([...value].map((char) => char.charCodeAt(0)));

describe('findReferenceDocumentType', () => {
  it('recognizes files by their content', () => {
    expect(findReferenceDocumentType(text('%PDF-1.7'))).toBe('application/pdf');
    expect(findReferenceDocumentType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(findReferenceDocumentType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
    expect(findReferenceDocumentType(text('<?xml version="1.0"?>'))).toBe('application/xml');
    expect(findReferenceDocumentType(bytes(0xef, 0xbb, 0xbf, ...text(' \n<?xml')))).toBe('application/xml');
  });

  it('knows nothing else', () => {
    for (const content of ['', '%PDF', '<html>', 'MZ', `${' '.repeat(70)}<?xml`]) {
      expect(findReferenceDocumentType(text(content))).toBeNull();
    }
  });
});
