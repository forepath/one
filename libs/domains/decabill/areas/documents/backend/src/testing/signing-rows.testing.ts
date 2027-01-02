import { createHash } from 'crypto';

import { DocumentPartyAction, DocumentPartyStatus, DocumentStatus } from '@decabill/documents-api';
import type { SignerSubject } from '@decabill/signing-api';

import type { DocumentFieldEntity } from '../entities/document-field.entity';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';

/** The value, failing the test when it is missing (instead of a non-null assertion). */
export function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('Expected a value');

  return value;
}

export const CONTENT = Buffer.from('%PDF-1.7 frozen content');
export const CONTENT_SHA = createHash('sha256').update(CONTENT).digest('hex');

export function makePng(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(25);

  ihdr.writeUInt32BE(13, 0);
  ihdr.write('IHDR', 4, 'ascii');
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ihdr,
    Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]),
  ]);
}

/** Deep copy keeping Dates and Buffers of this realm. */
export function clone<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;

  if (value instanceof Date) return new Date(value.getTime()) as T;

  if (Buffer.isBuffer(value)) return Buffer.from(value) as T;

  if (Array.isArray(value)) return value.map((entry) => clone(entry)) as T;

  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, clone(entry)])) as T;
}

/** The signature names its key and what was signed, so both can be read from it. */
export function createSigning(): Record<'getSignerKey' | 'signDetached', jest.Mock> {
  return {
    getSignerKey: jest.fn(async (_tenantId: string, type: string, ownerId: string, _subject: SignerSubject) => ({
      id: `key:${type}:${ownerId}`,
      certificateSerial: '01',
      fingerprint: `sha256:${ownerId}`,
    })),
    signDetached: jest.fn(async (_tenantId: string, keyId: string, data: Buffer) => `${keyId}/${data.toString('hex')}`),
  };
}

export function document(overrides: Partial<DocumentEntity> = {}): DocumentEntity {
  return {
    id: 'doc-1',
    tenantId: 'default',
    number: 'DOC-2026-00001',
    title: 'Contract',
    language: 'en',
    status: DocumentStatus.IN_PROGRESS,
    contentStorageKey: 'default/DOC-2026-00001/DOC-2026-00001-content.pdf',
    contentSha256: CONTENT_SHA,
    contentPageCount: 2,
    expiresAt: new Date(Date.now() + 10 * 86_400_000),
    reminderFirstDays: 3,
    reminderIntervalDays: 5,
    nextReminderAt: null,
    allowPaper: true,
    ...overrides,
  } as DocumentEntity;
}

export function party(overrides: Partial<DocumentPartyEntity>): DocumentPartyEntity {
  return {
    documentId: 'doc-1',
    tenantId: 'default',
    action: DocumentPartyAction.SIGN,
    status: DocumentPartyStatus.PENDING,
    signingOrder: 1,
    otpFailedAttempts: 0,
    createdAt: new Date(),
    ...overrides,
  } as DocumentPartyEntity;
}

export function field(overrides: Partial<DocumentFieldEntity>): DocumentFieldEntity {
  return {
    documentId: 'doc-1',
    tenantId: 'default',
    required: true,
    blockId: 'b1',
    areas: [{ page: 1, x: 0.1, y: 0.8, w: 0.3, h: 0.07 }],
    value: null,
    filledAt: null,
    ...overrides,
  } as DocumentFieldEntity;
}
