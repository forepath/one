import { createHmac, timingSafeEqual } from 'node:crypto';

import {
  STORED_FILE_SIGNATURE_VERSION,
  STORED_FILE_SIGNATURE_VERSION_V2,
} from '../constants/stored-file-signature.constants';
import type { StoredFileSignatureEnvelopeParts } from '../types/stored-file.types';

export function buildStoredFileSignatureEnvelopeV1(parts: StoredFileSignatureEnvelopeParts): string {
  return [
    STORED_FILE_SIGNATURE_VERSION,
    parts.tenantId,
    parts.scope,
    parts.storageKey.replace(/\\/g, '/'),
    parts.contentMd5,
    parts.contentSha1,
    parts.contentSha256,
    parts.contentSha512,
    String(parts.byteSize),
    parts.registryFileId,
  ].join('\n');
}

export function signStoredFileV1(secret: string, parts: StoredFileSignatureEnvelopeParts): string {
  const envelope = buildStoredFileSignatureEnvelopeV1(parts);

  return createHmac('sha256', secret).update(envelope, 'utf8').digest('hex');
}

export function verifyStoredFileV1(
  secret: string,
  parts: StoredFileSignatureEnvelopeParts,
  signatureHex: string,
): boolean {
  const expected = signStoredFileV1(secret, parts);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signatureHex, 'utf8');

  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, actualBuf);
}

/** v2 envelope: like v1, with the version tag `v2` and the key id after it. */
export function buildStoredFileSignatureEnvelopeV2(kid: string, parts: StoredFileSignatureEnvelopeParts): string {
  return [
    STORED_FILE_SIGNATURE_VERSION_V2,
    kid,
    ...buildStoredFileSignatureEnvelopeV1(parts).split('\n').slice(1),
  ].join('\n');
}

export function signStoredFileV2(secret: string, kid: string, parts: StoredFileSignatureEnvelopeParts): string {
  return createHmac('sha256', secret).update(buildStoredFileSignatureEnvelopeV2(kid, parts), 'utf8').digest('hex');
}

export function verifyStoredFileV2(
  secret: string,
  kid: string,
  parts: StoredFileSignatureEnvelopeParts,
  signatureHex: string,
): boolean {
  const expectedBuf = Buffer.from(signStoredFileV2(secret, kid, parts), 'utf8');
  const actualBuf = Buffer.from(signatureHex, 'utf8');

  return expectedBuf.length === actualBuf.length && timingSafeEqual(expectedBuf, actualBuf);
}
