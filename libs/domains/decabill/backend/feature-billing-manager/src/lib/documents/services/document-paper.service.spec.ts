import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';

import { DOCUMENT_UPLOAD_MAX_BYTES, DocumentSignatureMethod, DocumentStatus } from '../constants/document.constants';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';

import { DocumentPaperService } from './document-paper.service';

function makePng(width: number, height: number): Buffer {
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

describe('DocumentPaperService', () => {
  const scan = Buffer.from('%PDF-1.4 scanned');
  const files = () => ({ scan: [{ buffer: scan }], signature: [{ buffer: makePng(300, 100) }] });
  let document: DocumentEntity;
  let party: DocumentPartyEntity;
  let repository: { findDocument: jest.Mock; findParty: jest.Mock };
  let signing: { recordSignature: jest.Mock };
  let service: DocumentPaperService;

  beforeEach(() => {
    document = { id: 'doc-1', status: DocumentStatus.IN_PROGRESS, allowPaper: true } as DocumentEntity;
    party = { id: 'p1', documentId: 'doc-1' } as DocumentPartyEntity;
    repository = { findDocument: jest.fn(async () => document), findParty: jest.fn(async () => party) };
    signing = { recordSignature: jest.fn(async () => ({ partyStatus: 'signed' })) };
    service = new DocumentPaperService(repository as never, signing as never);
  });

  it('checks the scan type and size and the cropped PNGs', () => {
    expect(service.checkFiles(files()).scan.type).toBe('application/pdf');
    expect(
      service.checkFiles({ ...files(), scan: [{ buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]) }] }).scan
        .type,
    ).toBe('image/jpeg');
    expect(() => service.checkFiles({ signature: files().signature })).toThrow(BadRequestException);
    expect(() => service.checkFiles({ ...files(), scan: [{ buffer: Buffer.from('<svg>evil</svg>') }] })).toThrow(
      UnsupportedMediaTypeException,
    );
    expect(() =>
      service.checkFiles({ ...files(), scan: [{ buffer: Buffer.alloc(DOCUMENT_UPLOAD_MAX_BYTES + 1) }] }),
    ).toThrow(PayloadTooLargeException);
    expect(() => service.checkFiles({ scan: files().scan })).toThrow('signature (cropped from the scan) is required');
    expect(() => service.checkFiles({ ...files(), signature: [{ buffer: Buffer.from('%PDF-1.4') }] })).toThrow(
      BadRequestException,
    );
    expect(() => service.checkFiles({ ...files(), initials: [{ buffer: makePng(5000, 10) }] })).toThrow('pixels');
  });

  it('lets signers upload only when paper is allowed and with a confirmation', async () => {
    const dto = { confirmationToken: 'c'.repeat(43), timeZone: 'UTC', consent: true, location: 'Berlin' };

    await service.signerUpload({ document, party, files: files(), dto, actorUserId: 'u1', meta: {} });
    expect(signing.recordSignature).toHaveBeenCalledWith(
      expect.objectContaining({
        method: DocumentSignatureMethod.PAPER,
        confirmationToken: 'c'.repeat(43),
        consent: true,
        paperScan: { buffer: scan, type: 'application/pdf' },
      }),
    );
    expect(signing.recordSignature.mock.calls[0][0].employeeUploadUserId).toBeUndefined();

    await expect(
      service.signerUpload({
        document,
        party,
        files: files(),
        dto: { ...dto, confirmationToken: undefined },
        meta: {},
      }),
    ).rejects.toThrow('confirmationToken is required');

    document.allowPaper = false;
    await expect(service.signerUpload({ document, party, files: files(), dto, meta: {} })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('records employee uploads with the uploader (no confirmation, no consent)', async () => {
    document.allowPaper = false;
    await service.employeeUpload({
      documentId: 'doc-1',
      partyId: 'p1',
      uploaderUserId: 'u-admin',
      files: files(),
      dto: { timeZone: 'Europe/Berlin', fields: { agree: true } },
      meta: { ipAddress: '10.0.0.1' },
    });

    expect(signing.recordSignature).toHaveBeenCalledWith(
      expect.objectContaining({
        document,
        party,
        method: DocumentSignatureMethod.PAPER,
        employeeUploadUserId: 'u-admin',
        consent: false,
        fields: { agree: true },
      }),
    );
  });

  it('hides drafts and unknown parties from employee uploads', async () => {
    repository.findParty.mockResolvedValue(null);
    await expect(
      service.employeeUpload({
        documentId: 'doc-1',
        partyId: 'x',
        uploaderUserId: 'u',
        files: files(),
        dto: { timeZone: 'UTC' },
        meta: {},
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    repository.findParty.mockResolvedValue(party);
    document.status = DocumentStatus.DRAFT;
    await expect(
      service.employeeUpload({
        documentId: 'doc-1',
        partyId: 'p1',
        uploaderUserId: 'u',
        files: files(),
        dto: { timeZone: 'UTC' },
        meta: {},
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
