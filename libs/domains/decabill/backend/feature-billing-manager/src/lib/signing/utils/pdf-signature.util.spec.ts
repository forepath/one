import { PDFDocument, StandardFonts } from 'pdf-lib';

import { createDetachedCmsSignature, verifyDetachedCmsSignature } from './cms-signature.util';
import {
  appendPdfSignature,
  extractPdfSignatures,
  hasPdfSignatures,
  lengthWithoutTrailingWhitespace,
} from './pdf-signature.util';
import {
  createLeafCertificate,
  createRootCertificate,
  exportSigningKey,
  importSigningKey,
  isIssuedBy,
  signDetachedRaw,
  verifyDetachedRaw,
} from './signing-crypto.util';

async function samplePdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const page = document.addPage([595, 842]);
  const font = await document.embedFont(StandardFonts.Helvetica);

  page.drawText('Hello signed world', { x: 50, y: 780, size: 14, font });
  document.addPage([595, 842]);

  // Default pdf-lib output uses object streams: the signer has to normalize it.
  return Buffer.from(await document.save());
}

describe('PDF signatures', () => {
  jest.setTimeout(30_000);

  it('issues certificates from a tenant root and round-trips stored keys', async () => {
    const root = await createRootCertificate({ commonName: 'Acme Signing CA', organization: 'Acme GmbH' }, 3650);
    const leaf = await createLeafCertificate({ commonName: 'Jane Doe', email: 'jane@example.com' }, root, 730);
    const stored = await exportSigningKey(leaf);
    const loaded = await importSigningKey(stored);
    const data = Buffer.from('evidence');
    const signature = await signDetachedRaw(loaded.privateKey, data);

    expect(await isIssuedBy(leaf.certificate, root.certificate)).toBe(true);
    expect(stored.fingerprint).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(await verifyDetachedRaw(loaded.publicKey, data, signature)).toBe(true);
    expect(await verifyDetachedRaw(loaded.publicKey, Buffer.from('other'), signature)).toBe(false);
    expect(leaf.certificate.notAfter.getTime()).toBeLessThanOrEqual(root.certificate.notAfter.getTime());
  });

  it('appends a signer signature and a platform seal that both verify', async () => {
    const root = await createRootCertificate({ commonName: 'Acme Signing CA' }, 3650);
    const signer = await createLeafCertificate({ commonName: 'Jane Doe', email: 'jane@example.com' }, root, 730);
    const seal = await createLeafCertificate({ commonName: 'Acme GmbH Document Seal' }, root, 365);
    const original = await samplePdf();

    expect(hasPdfSignatures(original)).toBe(false);

    const first = await appendPdfSignature(
      original,
      {
        fieldName: 'Signer-1',
        name: 'Jane Doe',
        reason: 'Approval',
        location: 'München',
        signingTime: new Date('2026-12-19T10:00:00Z'),
      },
      (bytes) => createDetachedCmsSignature(bytes, signer, [root.certificate]),
    );
    const second = await appendPdfSignature(
      first,
      { fieldName: 'Seal', name: 'Acme GmbH', reason: 'Document seal', signingTime: new Date('2026-12-19T10:05:00Z') },
      (bytes) => createDetachedCmsSignature(bytes, seal, [root.certificate]),
    );
    const signatures = extractPdfSignatures(second);

    expect(signatures).toHaveLength(2);
    expect(signatures[0].coversWholeFile).toBe(false);
    expect(signatures[1].coversWholeFile).toBe(true);
    expect(signatures[0].location).toBe('München');
    expect(signatures[0].subFilter).toBe('ETSI.CAdES.detached');
    expect(signatures[1].signingTime?.toISOString()).toBe('2026-12-19T10:05:00.000Z');

    for (const signature of signatures) {
      const result = await verifyDetachedCmsSignature(signature.cms, signature.signedBytes, [root.certificate]);

      expect(result).toEqual(expect.objectContaining({ valid: true, intact: true, trusted: true }));
    }

    // Still a readable PDF with both pages.
    const reloaded = await PDFDocument.load(second);

    expect(reloaded.getPageCount()).toBe(2);
  });

  it('detects tampering and untrusted roots', async () => {
    const root = await createRootCertificate({ commonName: 'Root A' }, 3650);
    const otherRoot = await createRootCertificate({ commonName: 'Root B' }, 3650);
    const seal = await createLeafCertificate({ commonName: 'Seal' }, root, 365);
    const signed = await appendPdfSignature(
      await samplePdf(),
      { fieldName: 'Seal', signingTime: new Date() },
      (bytes) => createDetachedCmsSignature(bytes, seal, [root.certificate]),
    );
    const [signature] = extractPdfSignatures(signed);
    const tampered = Buffer.from(signature.signedBytes);

    tampered[100] = tampered[100] ^ 0xff;

    await expect(verifyDetachedCmsSignature(signature.cms, tampered, [root.certificate])).resolves.toEqual(
      expect.objectContaining({ valid: false, intact: false }),
    );
    await expect(
      verifyDetachedCmsSignature(signature.cms, signature.signedBytes, [otherRoot.certificate]),
    ).resolves.toEqual(expect.objectContaining({ valid: false, intact: true, trusted: false }));
  });

  it('rejects a foreign signature that carries genuine tenant certificates (chain bound to the signer)', async () => {
    const root = await createRootCertificate({ commonName: 'Tenant CA' }, 3650);
    const seal = await createLeafCertificate({ commonName: 'Tenant Seal' }, root, 365);
    const attackerRoot = await createRootCertificate({ commonName: 'Attacker CA' }, 3650);
    const attacker = await createLeafCertificate({ commonName: 'Tenant Seal' }, attackerRoot, 365);
    const forged = await appendPdfSignature(
      await samplePdf(),
      { fieldName: 'Seal', name: 'Tenant GmbH', signingTime: new Date() },
      // Signed by the attacker; the genuine tenant leaf (and root) are appended last in the certificate set.
      (bytes) =>
        createDetachedCmsSignature(bytes, attacker, [attackerRoot.certificate, seal.certificate, root.certificate]),
    );
    const [signature] = extractPdfSignatures(forged);
    const result = await verifyDetachedCmsSignature(signature.cms, signature.signedBytes, [root.certificate]);

    expect(result).toEqual(expect.objectContaining({ intact: true, trusted: false, valid: false }));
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
