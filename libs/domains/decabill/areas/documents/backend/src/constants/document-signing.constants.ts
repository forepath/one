import { DOCUMENT_UPLOAD_MAX_BYTES } from '@decabill/documents-api';

import type { PaperScanType } from '../types/document-signatures.types';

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
/** A new code is not sent again within this time (resends answer the same; the throttler limits the rest). */
export const DOCUMENT_SIGNING_CODE_RESEND_INTERVAL_MS = 30_000;
export const DOCUMENT_PAPER_SCAN_MAX_BYTES = DOCUMENT_UPLOAD_MAX_BYTES;
export const DOCUMENT_SIGNING_TEXT_FIELD_MAX_LENGTH = 500;
export const DOCUMENT_SIGNING_LOCATION_MAX_LENGTH = 200;

export const PAPER_SCAN_EXTENSIONS: Readonly<Record<PaperScanType, string>> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

/** Multipart limits of paper uploads: the scan (15 MiB) plus the cropped signature / initials PNGs. */
export const PAPER_UPLOAD_FILE_FIELDS = [
  { name: 'scan', maxCount: 1 },
  { name: 'signature', maxCount: 1 },
  { name: 'initials', maxCount: 1 },
];
