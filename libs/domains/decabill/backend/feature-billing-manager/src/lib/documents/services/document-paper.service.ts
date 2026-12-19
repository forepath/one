import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';

import { DocumentSignatureMethod, DocumentStatus } from '../constants/document.constants';
import type { DocumentSigningResultDto, PaperSignatureDto, PaperSignatureFiles } from '../dto/document-signing.dto';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';
import { DocumentPartySigningRepository } from '../repositories/document-party-signing.repository';

import type { SigningRequestMeta } from './document-signer-auth.service';
import { DocumentSigningService } from './document-signing.service';
import {
  assertSignaturePng,
  DOCUMENT_PAPER_SCAN_MAX_BYTES,
  type PaperScanType,
  sniffPaperScan,
} from './document-signing.utils';

/** Checked files of a paper signature. */
export interface PaperSignatureUpload {
  scan: { buffer: Buffer; type: PaperScanType };
  signature: Buffer;
  initials: Buffer | null;
}

/**
 * Paper signatures: the signer printed, signed by hand and uploads the scan (after confirming like for an electronic
 * signature), or an employee uploads it on the signer's behalf (recorded as `employee_upload`). The browser crops the
 * signature from the scan; the scan is archived and the signer key still signs the evidence.
 */
@Injectable()
export class DocumentPaperService {
  constructor(
    private readonly repository: DocumentPartySigningRepository,
    private readonly signing: DocumentSigningService,
  ) {}

  /** Signer upload (account or link): needs paper signing allowed on the document and a confirmation token. */
  async signerUpload(input: {
    document: DocumentEntity;
    party: DocumentPartyEntity;
    files: PaperSignatureFiles | undefined;
    dto: PaperSignatureDto;
    actorUserId?: string | null;
    meta: SigningRequestMeta;
  }): Promise<DocumentSigningResultDto> {
    if (!input.document.allowPaper) {
      throw new ForbiddenException('Paper signatures are not allowed for this document');
    }

    if (!input.dto.confirmationToken) {
      throw new BadRequestException('confirmationToken is required');
    }

    const upload = this.checkFiles(input.files);

    return await this.signing.recordSignature({
      document: input.document,
      party: input.party,
      method: DocumentSignatureMethod.PAPER,
      confirmationToken: input.dto.confirmationToken,
      actorUserId: input.actorUserId ?? null,
      fields: input.dto.fields ?? null,
      signatureImage: upload.signature,
      initialsImage: upload.initials,
      paperScan: upload.scan,
      location: input.dto.location ?? null,
      timeZone: input.dto.timeZone,
      consent: input.dto.consent === true,
      meta: input.meta,
    });
  }

  /** Employee upload on the signer's behalf (`documents:admin`); the uploader is recorded in the evidence. */
  async employeeUpload(input: {
    documentId: string;
    partyId: string;
    uploaderUserId: string;
    files: PaperSignatureFiles | undefined;
    dto: PaperSignatureDto;
    meta: SigningRequestMeta;
  }): Promise<DocumentSigningResultDto> {
    const document = await this.repository.findDocument(input.documentId);
    const party = document ? await this.repository.findParty(document.id, input.partyId) : null;

    if (!document || document.status === DocumentStatus.DRAFT || !party) {
      throw new NotFoundException('Document not found');
    }

    const upload = this.checkFiles(input.files);

    return await this.signing.recordSignature({
      document,
      party,
      method: DocumentSignatureMethod.PAPER,
      employeeUploadUserId: input.uploaderUserId,
      fields: input.dto.fields ?? null,
      signatureImage: upload.signature,
      initialsImage: upload.initials,
      paperScan: upload.scan,
      location: input.dto.location ?? null,
      timeZone: input.dto.timeZone,
      consent: false,
      meta: input.meta,
    });
  }

  /** Scan: PDF / JPEG / PNG (sniffed), at most 15 MiB; cropped signature (and initials): bounded PNGs. */
  checkFiles(files: PaperSignatureFiles | undefined): PaperSignatureUpload {
    const scan = files?.scan?.[0]?.buffer;
    const signature = files?.signature?.[0]?.buffer;
    const initials = files?.initials?.[0]?.buffer ?? null;

    if (!scan || scan.length === 0) {
      throw new BadRequestException('scan is required');
    }

    if (scan.length > DOCUMENT_PAPER_SCAN_MAX_BYTES) {
      throw new PayloadTooLargeException(`scan must not exceed ${DOCUMENT_PAPER_SCAN_MAX_BYTES} bytes`);
    }

    const type = sniffPaperScan(scan);

    if (!type) {
      throw new UnsupportedMediaTypeException('scan must be a PDF, JPEG or PNG file');
    }

    if (!signature) {
      throw new BadRequestException('signature (cropped from the scan) is required');
    }

    return {
      scan: { buffer: scan, type },
      signature: assertSignaturePng(signature, 'signature'),
      initials: initials ? assertSignaturePng(initials, 'initials') : null,
    };
  }
}
