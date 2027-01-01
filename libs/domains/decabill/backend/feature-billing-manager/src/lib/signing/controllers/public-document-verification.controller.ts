import { Public } from '@forepath/identity/backend';
import {
  BadRequestException,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';

import { ADMIN_FILE_MANAGER_MAX_VERIFY_BYTES } from '../../constants/admin-file-manager.constants';
import type { DocumentIdLookupResponseDto, DocumentVerificationResponseDto } from '../dto/document-verification.dto';
import { DocumentVerificationService } from '../services/document-verification.service';

/** Unauthenticated verification: strict per-client limit (uploads are hashed and parsed). */
export const PUBLIC_DOCUMENT_VERIFICATION_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

/**
 * Public verification of issued documents (`/verify` page of the console): upload a file or look up a printed
 * Document ID. Answers contain no personal data beyond the uploaded file's own signatures; uploads are not stored.
 */
@Controller('public/documents/verify')
@Public({
  reason: 'Everybody can check the signature of a document',
  protectedBy: 'returns the result of the check only, and request limit',
})
@Throttle(PUBLIC_DOCUMENT_VERIFICATION_THROTTLE)
export class PublicDocumentVerificationController {
  constructor(private readonly verification: DocumentVerificationService) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(FileInterceptor('document', { limits: { fileSize: ADMIN_FILE_MANAGER_MAX_VERIFY_BYTES, files: 1 } }))
  async verify(
    @UploadedFile() document?: { buffer?: Buffer; size?: number },
  ): Promise<DocumentVerificationResponseDto> {
    return await this.verification.verifyUpload(document?.buffer, document?.size);
  }

  @Get('document-id')
  @Header('Cache-Control', 'no-store')
  async lookup(@Query('documentId') documentId?: string): Promise<DocumentIdLookupResponseDto> {
    const trimmed = documentId?.trim();

    if (trimmed !== undefined && !(/^[A-Fa-f0-9]+$/.test(trimmed) && (trimmed.length === 7 || trimmed.length === 40))) {
      throw new BadRequestException('Document ID must be 7 or 40 hexadecimal characters');
    }

    return await this.verification.lookupDocumentId(documentId);
  }
}
