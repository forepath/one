import { createHash, webcrypto } from 'node:crypto';

import type * as x509 from '@peculiar/x509';
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';

const OID_DATA = '1.2.840.113549.1.7.1';
const OID_SIGNED_DATA = '1.2.840.113549.1.7.2';
const OID_CONTENT_TYPE = '1.2.840.113549.1.9.3';
const OID_MESSAGE_DIGEST = '1.2.840.113549.1.9.4';
/** ESS signing-certificate-v2 (RFC 5035): mandatory signed attribute of CAdES / PAdES baseline signatures. */
const OID_SIGNING_CERTIFICATE_V2 = '1.2.840.113549.1.9.16.2.47';
let engineReady = false;

function ensureEngine(): void {
  if (engineReady) {
    return;
  }

  pkijs.setEngine(
    'node-webcrypto',
    new pkijs.CryptoEngine({ name: 'node-webcrypto', crypto: webcrypto as unknown as Crypto }),
  );
  engineReady = true;
}

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function toPkijsCertificate(certificate: x509.X509Certificate): pkijs.Certificate {
  return pkijs.Certificate.fromBER(toArrayBuffer(new Uint8Array(certificate.rawData)));
}

function signingCertificateV2(certificate: x509.X509Certificate): pkijs.Attribute {
  const certHash = createHash('sha256').update(Buffer.from(certificate.rawData)).digest();
  // SigningCertificateV2 ::= SEQUENCE { certs SEQUENCE OF ESSCertIDv2 }; ESSCertIDv2 ::= SEQUENCE { certHash }
  // (hashAlgorithm defaults to SHA-256 and is omitted, issuerSerial is optional).
  const value = new asn1js.Sequence({
    value: [
      new asn1js.Sequence({
        value: [new asn1js.Sequence({ value: [new asn1js.OctetString({ valueHex: certHash })] })],
      }),
    ],
  });

  return new pkijs.Attribute({ type: OID_SIGNING_CERTIFICATE_V2, values: [value] });
}

/**
 * CAdES-detached signature (CMS SignedData without encapsulated content) over `data` (for PDFs: the bytes covered
 * by the signature's ByteRange). Signed attributes: content type, message digest, signing-certificate-v2; the signing
 * time lives in the PDF signature dictionary (`/M`), as PAdES requires. Returns the DER encoded ContentInfo.
 */
export async function createDetachedCmsSignature(
  data: Uint8Array,
  signer: { privateKey: CryptoKey; certificate: x509.X509Certificate },
  chain: x509.X509Certificate[] = [],
): Promise<Buffer> {
  ensureEngine();

  const certificate = toPkijsCertificate(signer.certificate);
  const digest = createHash('sha256').update(data).digest();
  const signedData = new pkijs.SignedData({
    version: 1,
    encapContentInfo: new pkijs.EncapsulatedContentInfo({ eContentType: OID_DATA }),
    signerInfos: [
      new pkijs.SignerInfo({
        version: 1,
        sid: new pkijs.IssuerAndSerialNumber({ issuer: certificate.issuer, serialNumber: certificate.serialNumber }),
        signedAttrs: new pkijs.SignedAndUnsignedAttributes({
          type: 0,
          attributes: [
            new pkijs.Attribute({ type: OID_CONTENT_TYPE, values: [new asn1js.ObjectIdentifier({ value: OID_DATA })] }),
            new pkijs.Attribute({ type: OID_MESSAGE_DIGEST, values: [new asn1js.OctetString({ valueHex: digest })] }),
            signingCertificateV2(signer.certificate),
          ],
        }),
      }),
    ],
    certificates: [certificate, ...chain.map(toPkijsCertificate)],
  });

  await signedData.sign(signer.privateKey, 0, 'SHA-256', toArrayBuffer(data));

  const contentInfo = new pkijs.ContentInfo({ contentType: OID_SIGNED_DATA, content: signedData.toSchema(true) });

  return Buffer.from(contentInfo.toSchema().toBER(false));
}

export interface CmsVerificationResult {
  /** Signature matches the data and the signer certificate chains to one of the trusted roots. */
  valid: boolean;
  /** Signature matches the data (independent of trust). */
  intact: boolean;
  /** Signer certificate chains to a trusted root. */
  trusted: boolean;
  signerSubject?: string;
  signerSerialNumber?: string;
  /** DER of the signer certificate (for fingerprints / registry lookups). */
  signerCertificateDer?: Buffer;
  error?: string;
}

/** Verifies a detached CMS signature over `data` against trusted root certificates. */
export async function verifyDetachedCmsSignature(
  cmsDer: Uint8Array,
  data: Uint8Array,
  trustedRoots: x509.X509Certificate[],
  at?: Date,
): Promise<CmsVerificationResult> {
  ensureEngine();

  try {
    const contentInfo = pkijs.ContentInfo.fromBER(toArrayBuffer(cmsDer));

    if (contentInfo.contentType !== OID_SIGNED_DATA) {
      return { valid: false, intact: false, trusted: false, error: 'Not a CMS SignedData structure' };
    }

    const signedData = new pkijs.SignedData({ schema: contentInfo.content });
    const signerInfo = signedData.signerInfos[0];
    const sid = signerInfo?.sid as pkijs.IssuerAndSerialNumber | undefined;
    const signerCertificate = (signedData.certificates ?? []).find(
      (candidate): candidate is pkijs.Certificate =>
        candidate instanceof pkijs.Certificate &&
        !!sid &&
        candidate.serialNumber.isEqual(sid.serialNumber) &&
        candidate.issuer.isEqual(sid.issuer),
    );
    const intactResult = await signedData.verify({
      signer: 0,
      data: toArrayBuffer(data),
      checkChain: false,
      extendedMode: true,
    });
    const intact = intactResult.signatureVerified === true;
    let trusted = false;

    if (intact && signerCertificate && trustedRoots.length) {
      // Validate the chain of the SIGNER certificate: pkijs builds the path of the last certificate of the list, so the
      // signer goes last, and the resulting path must start at it (an attacker could otherwise append a genuine tenant
      // certificate to a CMS signed with their own certificate).
      const signerDer = Buffer.from(signerCertificate.toSchema().toBER(false));
      const others = (signedData.certificates ?? []).filter(
        (c): c is pkijs.Certificate =>
          c instanceof pkijs.Certificate && !Buffer.from(c.toSchema().toBER(false)).equals(signerDer),
      );
      const chainEngine = new pkijs.CertificateChainValidationEngine({
        trustedCerts: trustedRoots.map(toPkijsCertificate),
        certs: [...others, signerCertificate],
        checkDate: at && at.getTime() <= Date.now() ? at : new Date(),
      });
      const chain = await chainEngine.verify();
      const path = chain.certificatePath ?? [];
      const pathHasSigner = path.some((certificate) =>
        Buffer.from(certificate.toSchema().toBER(false)).equals(signerDer),
      );

      trusted = chain.result === true && pathHasSigner;
    }

    return {
      valid: intact && trusted,
      intact,
      trusted,
      signerSubject: signerCertificate?.subject.typesAndValues
        .map((tv) => `${tv.type}=${tv.value.valueBlock.value}`)
        .join(', '),
      signerSerialNumber: signerCertificate
        ? Buffer.from(signerCertificate.serialNumber.valueBlock.valueHexView).toString('hex')
        : undefined,
      signerCertificateDer: signerCertificate ? Buffer.from(signerCertificate.toSchema().toBER(false)) : undefined,
    };
  } catch (error) {
    return { valid: false, intact: false, trusted: false, error: (error as Error).message };
  }
}
