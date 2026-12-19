import { createHash, randomBytes, timingSafeEqual } from 'crypto';

import { BadRequestException } from '@nestjs/common';

import {
  DOCUMENT_SIGNATURE_IMAGE_MAX_BYTES,
  DOCUMENT_SIGNATURE_IMAGE_MAX_PIXELS,
  DOCUMENT_UPLOAD_MAX_BYTES,
  DocumentPartyAction,
  DocumentPartyStatus,
  DocumentStatus,
  type DocumentSignatureMethod,
} from '../constants/document.constants';
import type { DocumentPartyEntity } from '../entities/document-party.entity';

/** Signing link tokens and confirmation tokens: 32 random bytes, base64url (43 characters). */
export const DOCUMENT_SIGNING_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Uniform answer for every unknown, expired or no longer usable signing link (no enumeration). */
export const DOCUMENT_SIGNING_LINK_INVALID_MESSAGE = 'This signing link is invalid or has expired.';
export const DOCUMENT_SIGNING_INVALID_CODE_MESSAGE = 'Invalid or expired confirmation code.';
export const DOCUMENT_SIGNING_TOO_MANY_ATTEMPTS_MESSAGE =
  'Too many invalid confirmation codes. Please request a new code.';
export const DOCUMENT_SIGNING_CONFIRMATION_INVALID_MESSAGE =
  'The signing confirmation is invalid or has expired. Please confirm again.';
export const DOCUMENT_SIGNING_NOT_ACTIONABLE_MESSAGE = 'This document cannot be signed by you at the moment.';

/** Setting: consent text shown to signers (`_EN` / `_DE` variants via the localized settings). */
export const DOCUMENT_SIGNING_CONSENT_TEXT_SETTING = 'DOCUMENT_SIGNING_CONSENT_TEXT';
/** Setting: lifetime of emailed signing codes in minutes. */
export const DOCUMENT_SIGNING_CODE_TTL_MINUTES_SETTING = 'DOCUMENT_SIGNING_CODE_TTL_MINUTES';

/** A new code is not sent again within this time (resends answer the same; the throttler limits the rest). */
export const DOCUMENT_SIGNING_CODE_RESEND_INTERVAL_MS = 30_000;

export const DOCUMENT_PAPER_SCAN_MAX_BYTES = DOCUMENT_UPLOAD_MAX_BYTES;
export const DOCUMENT_SIGNING_TEXT_FIELD_MAX_LENGTH = 500;
export const DOCUMENT_SIGNING_LOCATION_MAX_LENGTH = 200;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_IEND_TRAILER = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const DATA_URL_PREFIX = /^data:image\/png;base64,/i;
const TIME_ZONE_PATTERN = /^[A-Za-z0-9_+\-/]{1,64}$/;

/** Fresh random token (signing link or confirmation). */
export function generateSigningToken(): string {
  return randomBytes(32).toString('base64url');
}

/** SHA-256 (hex) of a token; only hashes are stored. */
export function hashSigningToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Constant-time comparison of a presented token against a stored hash. */
export function signingTokenMatches(token: string | null | undefined, storedHash: string | null | undefined): boolean {
  if (!token || !storedHash || !DOCUMENT_SIGNING_TOKEN_PATTERN.test(token)) {
    return false;
  }

  const actual = Buffer.from(hashSigningToken(token), 'utf8');
  const expected = Buffer.from(storedHash, 'utf8');

  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function sha256Hex(content: Buffer | string): string {
  return createHash('sha256').update(content).digest('hex');
}

/** Positive integer from the environment / settings, else the fallback. */
export function positiveIntegerSetting(key: string, fallback: number): number {
  const value = Number(process.env[key]);

  return Number.isInteger(value) && value > 0 ? value : fallback;
}

/** Normalized email of an external signer identity (trimmed, lower case). */
export function normalizeSignerEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Decodes a PNG given as data URL or plain base64 (bounded before decoding). */
export function decodeSignatureImage(input: string, label = 'signatureImage'): Buffer {
  const raw = input.trim().replace(DATA_URL_PREFIX, '');
  const maxEncodedLength = Math.ceil((DOCUMENT_SIGNATURE_IMAGE_MAX_BYTES * 4) / 3) + 4;

  if (!raw || raw.length > maxEncodedLength || !BASE64_PATTERN.test(raw)) {
    throw new BadRequestException(`${label} must be a base64 encoded PNG image`);
  }

  return assertSignaturePng(Buffer.from(raw, 'base64'), label);
}

/**
 * Checks a signature image: PNG magic bytes, complete file (IEND trailer), size and IHDR dimensions within the limits.
 * Returns the buffer unchanged.
 */
export function assertSignaturePng(buffer: Buffer | null | undefined, label = 'signatureImage'): Buffer {
  if (!buffer || buffer.length < 33 + PNG_IEND_TRAILER.length) {
    throw new BadRequestException(`${label} must be a PNG image`);
  }

  if (buffer.length > DOCUMENT_SIGNATURE_IMAGE_MAX_BYTES) {
    throw new BadRequestException(`${label} must not exceed ${DOCUMENT_SIGNATURE_IMAGE_MAX_BYTES} bytes`);
  }

  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new BadRequestException(`${label} must be a PNG image`);
  }

  if (buffer.readUInt32BE(8) !== 13 || buffer.toString('ascii', 12, 16) !== 'IHDR') {
    throw new BadRequestException(`${label} must be a PNG image`);
  }

  if (!buffer.subarray(buffer.length - PNG_IEND_TRAILER.length).equals(PNG_IEND_TRAILER)) {
    throw new BadRequestException(`${label} must be a complete PNG image`);
  }

  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);

  if (
    width < 1 ||
    height < 1 ||
    width > DOCUMENT_SIGNATURE_IMAGE_MAX_PIXELS ||
    height > DOCUMENT_SIGNATURE_IMAGE_MAX_PIXELS
  ) {
    throw new BadRequestException(
      `${label} must be at most ${DOCUMENT_SIGNATURE_IMAGE_MAX_PIXELS} x ${DOCUMENT_SIGNATURE_IMAGE_MAX_PIXELS} pixels`,
    );
  }

  return buffer;
}

export type PaperScanType = 'application/pdf' | 'image/jpeg' | 'image/png';

/** Sniffs a paper scan (PDF, JPEG, PNG; content type of the upload is not trusted). */
export function sniffPaperScan(buffer: Buffer | null | undefined): PaperScanType | null {
  if (!buffer || buffer.length < 8) {
    return null;
  }

  if (buffer.toString('ascii', 0, 5) === '%PDF-') {
    return 'application/pdf';
  }

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  if (buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return 'image/png';
  }

  return null;
}

export const PAPER_SCAN_EXTENSIONS: Readonly<Record<PaperScanType, string>> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

/** IANA time zone known to the runtime (`Europe/Berlin`, `UTC`). */
export function isValidTimeZone(value: string | null | undefined): value is string {
  if (!value || !TIME_ZONE_PATTERN.test(value)) {
    return false;
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });

    return true;
  } catch {
    return false;
  }
}

/** Short version id of a consent text (first 16 hex characters of its SHA-256). */
export function consentVersion(text: string): string {
  return sha256Hex(text).slice(0, 16);
}

/** Input of the evidence hash a signer key signs. */
export interface SignedHashInput {
  documentId: string;
  partyId: string;
  contentSha256: string;
  method: DocumentSignatureMethod;
  /** Text values of the party's fields (signature / initials fields: `signed`). */
  fields: Record<string, string>;
  signatureImageSha256?: string | null;
  initialsImageSha256?: string | null;
  paperScanSha256?: string | null;
  signedAt: Date;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((key) => [key, canonicalize((value as Record<string, unknown>)[key])]),
    );
  }

  return value;
}

/** Canonical JSON (sorted keys) of the evidence a signer key signs. */
export function canonicalSignaturePayload(input: SignedHashInput): string {
  return JSON.stringify(
    canonicalize({
      v: 1,
      documentId: input.documentId,
      partyId: input.partyId,
      contentSha256: input.contentSha256,
      method: input.method,
      fields: input.fields,
      signatureImageSha256: input.signatureImageSha256 ?? null,
      initialsImageSha256: input.initialsImageSha256 ?? null,
      paperScanSha256: input.paperScanSha256 ?? null,
      signedAt: input.signedAt.toISOString(),
    }),
  );
}

/** SHA-256 (hex) over the canonical evidence; the signer key signs its 32 raw bytes (`signDetachedRaw`). */
export function computeSignedHash(input: SignedHashInput): string {
  return sha256Hex(canonicalSignaturePayload(input));
}

/** Signing parties that still count (copy recipients and replaced parties do not sign). */
export function signingParties(parties: readonly DocumentPartyEntity[]): DocumentPartyEntity[] {
  return parties.filter(
    (party) => party.action === DocumentPartyAction.SIGN && party.status !== DocumentPartyStatus.REPLACED,
  );
}

/** Lowest signing order with an unsigned party (the active tier), null when every signer signed. */
export function activeSigningTier(parties: readonly DocumentPartyEntity[]): number | null {
  const open = signingParties(parties).filter((party) => party.status !== DocumentPartyStatus.SIGNED);

  return open.length === 0 ? null : Math.min(...open.map((party) => party.signingOrder));
}

/** The party may act now: document in progress, party invited (or viewed) and in the active tier. */
export function canPartyAct(
  documentStatus: DocumentStatus,
  party: DocumentPartyEntity,
  parties: readonly DocumentPartyEntity[],
): boolean {
  return (
    documentStatus === DocumentStatus.IN_PROGRESS &&
    party.action === DocumentPartyAction.SIGN &&
    (party.status === DocumentPartyStatus.INVITED || party.status === DocumentPartyStatus.VIEWED) &&
    activeSigningTier(parties) === party.signingOrder
  );
}

/** Client details of a request for events and evidence (`req.ip` honours the app-wide trust proxy setting). */
export function signingRequestMeta(req: { ip?: string; headers?: Record<string, string | string[] | undefined> }): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  const userAgent = req.headers?.['user-agent'];

  return {
    // IPv4 clients behind an IPv6 socket appear as `::ffff:a.b.c.d`: record the plain IPv4 address.
    ipAddress: req.ip?.replace(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i, '$1').slice(0, 64) || null,
    userAgent: (Array.isArray(userAgent) ? userAgent[0] : userAgent)?.slice(0, 512) || null,
  };
}

/** Multipart limits of paper uploads: the scan (15 MiB) plus the cropped signature / initials PNGs. */
export const PAPER_UPLOAD_FILE_FIELDS = [
  { name: 'scan', maxCount: 1 },
  { name: 'signature', maxCount: 1 },
  { name: 'initials', maxCount: 1 },
];
