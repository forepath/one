import { BadRequestException } from '@nestjs/common';

import {
  DOCUMENT_SIGNATURE_IMAGE_MAX_BYTES,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSignatureMethod,
  DocumentStatus,
} from '../constants/document.constants';
import type { DocumentPartyEntity } from '../entities/document-party.entity';

import {
  activeSigningTier,
  assertSignaturePng,
  canPartyAct,
  computeSignedHash,
  consentVersion,
  decodeSignatureImage,
  generateSigningToken,
  hashSigningToken,
  isValidTimeZone,
  signingRequestMeta,
  signingTokenMatches,
  sniffPaperScan,
} from './document-signing.utils';

/** Minimal structurally valid PNG (signature, IHDR with dimensions, IEND trailer). */
function makePng(width: number, height: number, padding = 0): Buffer {
  const ihdr = Buffer.alloc(25);

  ihdr.writeUInt32BE(13, 0);
  ihdr.write('IHDR', 4, 'ascii');
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);
  ihdr.set([8, 6, 0, 0, 0], 16);

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ihdr,
    Buffer.alloc(padding),
    Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]),
  ]);
}

function party(overrides: Partial<DocumentPartyEntity>): DocumentPartyEntity {
  return {
    id: 'p',
    action: DocumentPartyAction.SIGN,
    status: DocumentPartyStatus.INVITED,
    signingOrder: 1,
    kind: DocumentPartyKind.EXTERNAL,
    ...overrides,
  } as DocumentPartyEntity;
}

describe('document signing utils', () => {
  describe('signature images', () => {
    it('accepts a bounded PNG', () => {
      const png = makePng(600, 200);

      expect(assertSignaturePng(png)).toBe(png);
      expect(decodeSignatureImage(`data:image/png;base64,${png.toString('base64')}`)).toEqual(png);
      expect(decodeSignatureImage(png.toString('base64'))).toEqual(png);
    });

    it('rejects other formats, truncated files and oversized images', () => {
      expect(() => assertSignaturePng(Buffer.from('%PDF-1.7 not a png at all, padding padding padding'))).toThrow(
        BadRequestException,
      );
      expect(() => assertSignaturePng(makePng(600, 200).subarray(0, 40))).toThrow(BadRequestException);
      expect(() => assertSignaturePng(makePng(2001, 10))).toThrow('at most 2000 x 2000 pixels');
      expect(() => assertSignaturePng(makePng(10, 2001))).toThrow('at most 2000 x 2000 pixels');
      expect(() => assertSignaturePng(makePng(0, 10))).toThrow(BadRequestException);
      expect(() => assertSignaturePng(makePng(10, 10, DOCUMENT_SIGNATURE_IMAGE_MAX_BYTES))).toThrow('must not exceed');
    });

    it('rejects non-base64 input and other data URLs before decoding', () => {
      expect(() => decodeSignatureImage('data:image/svg+xml;base64,PHN2Zz4=')).toThrow(BadRequestException);
      expect(() => decodeSignatureImage('not base64!')).toThrow(BadRequestException);
      expect(() => decodeSignatureImage('A'.repeat(800_000))).toThrow(BadRequestException);
    });
  });

  it('sniffs paper scans', () => {
    expect(sniffPaperScan(Buffer.from('%PDF-1.7\n...'))).toBe('application/pdf');
    expect(sniffPaperScan(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]))).toBe('image/jpeg');
    expect(sniffPaperScan(makePng(10, 10))).toBe('image/png');
    expect(sniffPaperScan(Buffer.from('GIF89a......'))).toBeNull();
    expect(sniffPaperScan(undefined)).toBeNull();
  });

  it('validates IANA time zones', () => {
    expect(isValidTimeZone('Europe/Berlin')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('Europe/Berlin; DROP')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });

  it('matches tokens against their SHA-256 only', () => {
    const token = generateSigningToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(signingTokenMatches(token, hashSigningToken(token))).toBe(true);
    expect(signingTokenMatches(generateSigningToken(), hashSigningToken(token))).toBe(false);
    expect(signingTokenMatches(token, null)).toBe(false);
    expect(signingTokenMatches('short', hashSigningToken('short'))).toBe(false);
  });

  it('hashes the evidence canonically (field order does not matter, values do)', () => {
    const base = {
      documentId: 'd',
      partyId: 'p',
      contentSha256: 'a'.repeat(64),
      method: DocumentSignatureMethod.ELECTRONIC,
      signedAt: new Date('2026-12-19T10:00:00Z'),
    };
    const first = computeSignedHash({ ...base, fields: { a: '1', b: '2' } });

    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(computeSignedHash({ ...base, fields: { b: '2', a: '1' } })).toBe(first);
    expect(computeSignedHash({ ...base, fields: { a: '1', b: '3' } })).not.toBe(first);
    expect(computeSignedHash({ ...base, fields: { a: '1', b: '2' }, signatureImageSha256: 'x' })).not.toBe(first);
    expect(consentVersion('text')).toHaveLength(16);
  });

  describe('signing order', () => {
    it('activates the lowest tier with unsigned signers, ignoring copies and replaced parties', () => {
      const parties = [
        party({ id: 'a', signingOrder: 1, status: DocumentPartyStatus.SIGNED }),
        party({ id: 'b', signingOrder: 2, status: DocumentPartyStatus.PENDING }),
        party({ id: 'c', signingOrder: 1, status: DocumentPartyStatus.REPLACED }),
        party({ id: 'd', signingOrder: 0, action: DocumentPartyAction.CC, status: DocumentPartyStatus.PENDING }),
      ];

      expect(activeSigningTier(parties)).toBe(2);
      expect(activeSigningTier([party({ status: DocumentPartyStatus.SIGNED })])).toBeNull();
    });

    it('lets only invited parties of the active tier of documents in progress act', () => {
      const first = party({ id: 'a', signingOrder: 1 });
      const second = party({ id: 'b', signingOrder: 2, status: DocumentPartyStatus.INVITED });
      const parties = [first, second];

      expect(canPartyAct(DocumentStatus.IN_PROGRESS, first, parties)).toBe(true);
      expect(canPartyAct(DocumentStatus.IN_PROGRESS, second, parties)).toBe(false);
      expect(canPartyAct(DocumentStatus.VOIDED, first, parties)).toBe(false);
      expect(canPartyAct(DocumentStatus.IN_PROGRESS, { ...first, status: DocumentPartyStatus.SIGNED }, parties)).toBe(
        false,
      );
    });
  });

  it('reads request meta (ip, first user agent)', () => {
    expect(signingRequestMeta({ ip: '10.0.0.1', headers: { 'user-agent': 'UA' } })).toEqual({
      ipAddress: '10.0.0.1',
      userAgent: 'UA',
    });
    expect(signingRequestMeta({})).toEqual({ ipAddress: null, userAgent: null });
  });

  it('records IPv4-mapped IPv6 client addresses as plain IPv4', () => {
    expect(signingRequestMeta({ ip: '::ffff:172.20.0.1', headers: {} }).ipAddress).toBe('172.20.0.1');
    expect(signingRequestMeta({ ip: '2001:db8::1', headers: {} }).ipAddress).toBe('2001:db8::1');
  });
});
