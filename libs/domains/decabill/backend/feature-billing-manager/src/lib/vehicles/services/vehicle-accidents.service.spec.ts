import { sanitizeFileName, sniffAttachmentType } from './vehicle-accidents.service';

describe('vehicle attachments', () => {
  it('detects the type from the content, not the client MIME type', () => {
    expect(sniffAttachmentType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe('image/jpeg');
    expect(sniffAttachmentType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('image/png');
    expect(sniffAttachmentType(Buffer.from('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '))).toBe('image/webp');
    expect(sniffAttachmentType(Buffer.from('\u0000\u0000\u0000\u0018ftypheic0000'))).toBe('image/heic');
    expect(sniffAttachmentType(Buffer.from('%PDF-1.7\n'))).toBe('application/pdf');
    expect(sniffAttachmentType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))).toBeNull();
    expect(sniffAttachmentType(Buffer.from('<html><script>alert(1)</script></html>'))).toBeNull();
  });

  it('sanitizes file names and forces the detected extension', () => {
    expect(sanitizeFileName('../../etc/passwd', 'application/pdf')).toBe('passwd.pdf');
    expect(sanitizeFileName('Schaden vorne links.HEIC', 'image/heic')).toBe('Schaden vorne links.heic');
    expect(sanitizeFileName('a"<b>.exe.jpg', 'image/jpeg')).toBe('a_b_.exe.jpg');
    expect(sanitizeFileName('', 'image/png')).toBe('file.png');
  });
});
