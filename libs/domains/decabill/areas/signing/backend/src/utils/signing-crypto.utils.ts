import { createHash, randomBytes, webcrypto } from 'node:crypto';

import type { SignerSubject } from '@decabill/signing-api';
import * as x509 from '@peculiar/x509';

import { SIGNING_KEY_ALGORITHM } from '../constants/signing.constants';
import type { ExportedSigningKey, SigningKeyMaterial } from '../types/signing-key.types';

const subtle = webcrypto.subtle as unknown as SubtleCrypto;

x509.cryptoProvider.set(webcrypto as unknown as Crypto);

function escapeDnValue(value: string): string {
  return value.replace(/[,+"\\<>;=]/g, (char) => `\\${char}`).trim();
}

/** Distinguished name string (`CN=…, O=…`) from a subject. */
export function buildDistinguishedName(subject: SignerSubject): string {
  const parts = [`CN=${escapeDnValue(subject.commonName || 'Unnamed')}`];

  if (subject.organization?.trim()) {
    parts.push(`O=${escapeDnValue(subject.organization)}`);
  }

  return parts.join(', ');
}

async function generateKeyPair(): Promise<CryptoKeyPair> {
  return (await subtle.generateKey(SIGNING_KEY_ALGORITHM, true, ['sign', 'verify'])) as CryptoKeyPair;
}

/** Positive random serial number (hex, 16 bytes, top bit cleared). */
function randomSerial(): string {
  const bytes = randomBytes(16);

  bytes[0] = bytes[0] & 0x7f;

  return bytes.toString('hex');
}

/** `sha256:<hex>` of the certificate's DER encoding. */
export function certificateFingerprint(certificate: x509.X509Certificate): string {
  return `sha256:${createHash('sha256').update(Buffer.from(certificate.rawData)).digest('hex')}`;
}

/** Self-signed root certificate of a tenant's signing CA. */
export async function createRootCertificate(
  subject: SignerSubject,
  validityDays: number,
  now = new Date(),
): Promise<SigningKeyMaterial> {
  const keys = await generateKeyPair();
  const name = buildDistinguishedName(subject);
  const certificate = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: randomSerial(),
    name,
    notBefore: now,
    notAfter: new Date(now.getTime() + validityDays * 86_400_000),
    signingAlgorithm: SIGNING_KEY_ALGORITHM,
    keys,
    extensions: [
      new x509.BasicConstraintsExtension(true, 0, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.keyCertSign | x509.KeyUsageFlags.cRLSign, true),
      await x509.SubjectKeyIdentifierExtension.create(keys.publicKey),
    ],
  });

  return { privateKey: keys.privateKey, publicKey: keys.publicKey, certificate };
}

/** End-entity certificate (platform seal or signer) issued by a tenant CA. */
export async function createLeafCertificate(
  subject: SignerSubject,
  issuer: SigningKeyMaterial,
  validityDays: number,
  now = new Date(),
): Promise<SigningKeyMaterial> {
  const keys = await generateKeyPair();
  const extensions: x509.Extension[] = [
    new x509.BasicConstraintsExtension(false, undefined, true),
    new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature | x509.KeyUsageFlags.nonRepudiation, true),
    await x509.SubjectKeyIdentifierExtension.create(keys.publicKey),
    await x509.AuthorityKeyIdentifierExtension.create(issuer.certificate),
  ];

  if (subject.email?.trim()) {
    extensions.push(new x509.SubjectAlternativeNameExtension([{ type: 'email', value: subject.email.trim() }]));
  }

  const notAfter = new Date(now.getTime() + validityDays * 86_400_000);
  const certificate = await x509.X509CertificateGenerator.create({
    serialNumber: randomSerial(),
    subject: buildDistinguishedName(subject),
    issuer: issuer.certificate.subject,
    notBefore: now,
    // A leaf never outlives its issuer.
    notAfter: notAfter > issuer.certificate.notAfter ? issuer.certificate.notAfter : notAfter,
    signingAlgorithm: SIGNING_KEY_ALGORITHM,
    publicKey: keys.publicKey,
    signingKey: issuer.privateKey,
    extensions,
  });

  return { privateKey: keys.privateKey, publicKey: keys.publicKey, certificate };
}

/** Storable form of key material. */
export async function exportSigningKey(material: SigningKeyMaterial): Promise<ExportedSigningKey> {
  const pkcs8 = Buffer.from(await subtle.exportKey('pkcs8', material.privateKey));
  const spki = Buffer.from(await subtle.exportKey('spki', material.publicKey));

  return {
    privateKeyPkcs8: pkcs8.toString('base64'),
    publicKeySpki: spki.toString('base64'),
    certificatePem: material.certificate.toString('pem'),
    serialNumber: material.certificate.serialNumber,
    fingerprint: certificateFingerprint(material.certificate),
    notBefore: material.certificate.notBefore,
    notAfter: material.certificate.notAfter,
  };
}

/** Loads stored key material (private key may be omitted for verification-only use). */
export async function importSigningKey(stored: {
  privateKeyPkcs8?: string | null;
  publicKeySpki: string;
  certificatePem: string;
}): Promise<SigningKeyMaterial> {
  const publicKey = await subtle.importKey(
    'spki',
    Buffer.from(stored.publicKeySpki, 'base64'),
    SIGNING_KEY_ALGORITHM,
    true,
    ['verify'],
  );
  const privateKey = stored.privateKeyPkcs8
    ? await subtle.importKey('pkcs8', Buffer.from(stored.privateKeyPkcs8, 'base64'), SIGNING_KEY_ALGORITHM, false, [
        'sign',
      ])
    : (undefined as unknown as CryptoKey);

  return { privateKey, publicKey, certificate: new x509.X509Certificate(stored.certificatePem) };
}

/** Raw ECDSA signature (IEEE P1363, base64) over data, e.g. the detached evidence signature of a signer. */
export async function signDetachedRaw(privateKey: CryptoKey, data: Uint8Array): Promise<string> {
  return Buffer.from(await subtle.sign(SIGNING_KEY_ALGORITHM, privateKey, new Uint8Array(data))).toString('base64');
}

/** Verifies {@link signDetachedRaw}. */
export async function verifyDetachedRaw(
  publicKey: CryptoKey,
  data: Uint8Array,
  signatureBase64: string,
): Promise<boolean> {
  return await subtle.verify(
    SIGNING_KEY_ALGORITHM,
    publicKey,
    new Uint8Array(Buffer.from(signatureBase64, 'base64')),
    new Uint8Array(data),
  );
}

/** Checks that a certificate was issued (signed) by the given CA certificate and is valid at a time. */
export async function isIssuedBy(
  certificate: x509.X509Certificate,
  issuer: x509.X509Certificate,
  at = new Date(),
): Promise<boolean> {
  if (certificate.issuer !== issuer.subject) {
    return false;
  }

  try {
    return await certificate.verify({ publicKey: issuer.publicKey, date: at });
  } catch {
    return false;
  }
}
