import { createPdf } from '../testing/signing-keys.testing';

import { extractPdfSignatures, hasPdfSignatures, lengthWithoutTrailingWhitespace } from './pdf-signature-reader.utils';
import { appendPdfSignature } from './pdf-signature-writer.utils';

describe('extractPdfSignatures', () => {
  // A DER element of five bytes is enough: the reader does not look into the signature.
  const cms = Buffer.from([0x30, 0x03, 1, 2, 3]);
  const signingTime = new Date('2026-12-19T10:00:00Z');

  it('reads the signature, what it covers and what it says', async () => {
    const signed = await appendPdfSignature(
      await createPdf(),
      { fieldName: 'Signer-1', name: 'Jörg (Chef)', reason: 'Approval', signingTime },
      async () => cms,
    );

    expect(hasPdfSignatures(signed)).toBe(true);

    const [signature, ...others] = extractPdfSignatures(signed);

    expect(others).toEqual([]);
    expect(signature).toMatchObject({
      cms,
      coversWholeFile: true,
      name: 'Jörg (Chef)',
      reason: 'Approval',
      location: undefined,
      signingTime,
      subFilter: 'ETSI.CAdES.detached',
    });
    expect(signature.signedBytes.length).toBe(signature.byteRange[1] + signature.byteRange[3]);
  });

  it('ignores ranges outside of the file', () => {
    expect(extractPdfSignatures(Buffer.from('/ByteRange [0 1 2 3000]'))).toEqual([]);
    expect(extractPdfSignatures(Buffer.from('/ByteRange [5 1 2 3]'))).toEqual([]);
    expect(extractPdfSignatures(Buffer.from('text'))).toEqual([]);
  });
});

describe('lengthWithoutTrailingWhitespace', () => {
  it('drops trailing whitespace and NUL padding only', () => {
    expect(lengthWithoutTrailingWhitespace('%%EOF\r\n\0\0 ')).toBe(5);
    expect(lengthWithoutTrailingWhitespace(' a b ')).toBe(4);
    expect(lengthWithoutTrailingWhitespace('\n\0 ')).toBe(0);
  });

  it('stays linear on long runs of padding followed by content', () => {
    const text = `${'\0 '.repeat(200_000)}x${'\0'.repeat(200_000)}`;
    const started = Date.now();

    expect(lengthWithoutTrailingWhitespace(text)).toBe(400_001);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
