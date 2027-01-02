import { paperSignatureFormData, pngDataUrlToBlob } from './paper-signature.utils';

describe('paper signatures', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';

  it('builds the paper form data', () => {
    const scan = new File([new Uint8Array([1])], 'scan.png', { type: 'image/png' });
    const body = paperSignatureFormData({
      scan,
      signatureImage: png,
      initialsImage: png,
      fields: { f1: 'x', c1: true },
      location: ' Berlin ',
      timeZone: 'Europe/Berlin',
      consent: true,
    });

    expect(body.get('scan')).toBeTruthy();
    expect(body.get('signature')).toBeTruthy();
    expect(body.get('initials')).toBeTruthy();
    expect(body.get('fields')).toBe(JSON.stringify({ f1: 'x', c1: true }));
    expect(body.get('location')).toBe('Berlin');
    expect(body.get('timeZone')).toBe('Europe/Berlin');
    expect(body.get('consent')).toBe('true');
  });

  it('converts PNG data URLs to blobs', () => {
    const blob = pngDataUrlToBlob(png);

    expect(blob.type).toBe('image/png');
    expect(blob.size).toBeGreaterThan(0);
  });
});
