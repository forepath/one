import { Public } from '@forepath/identity/backend';
import { buildUploadLimits } from '@forepath/shared/backend/util-security';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';

import { DOCUMENT_UPLOAD_MAX_BYTES } from '../constants/document.constants';
import {
  DeclineDocumentDto,
  type DocumentSigningCodeResponseDto,
  type DocumentSigningConfirmationResponseDto,
  type DocumentSigningResultDto,
  type DocumentSigningSessionDto,
  PaperSignatureDto,
  type PaperSignatureFiles,
  SignDocumentDto,
  VerifyDocumentSigningCodeDto,
} from '../dto/document-signing.dto';
import { PAPER_UPLOAD_FILE_FIELDS, signingRequestMeta } from '../services/document-signing.utils';
import { PublicDocumentSigningService } from '../services/public-document-signing.service';

/** Unauthenticated signing links: stricter per-client limit (link checks, emailed codes, code guesses). */
export const PUBLIC_DOCUMENT_SIGNING_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

/**
 * External signers: everything is addressed by the link token from the invitation email. Responses are never cached
 * and never send the URL (with its token) as referrer.
 */
@Controller('public/documents/sign')
@Public({ reason: 'Signers do not need an account', protectedBy: 'secret link, one-time code and request limit' })
@Throttle(PUBLIC_DOCUMENT_SIGNING_THROTTLE)
export class PublicDocumentSigningController {
  constructor(private readonly publicSigning: PublicDocumentSigningService) {}

  @Get(':token')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  async session(@Param('token') token: string, @Req() req: Request): Promise<DocumentSigningSessionDto> {
    return await this.publicSigning.session(token, signingRequestMeta(req));
  }

  @Get(':token/content')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  async content(@Param('token') token: string): Promise<StreamableFile> {
    const { number, pdf } = await this.publicSigning.content(token);

    return new StreamableFile(pdf, { type: 'application/pdf', disposition: `inline; filename="${number}.pdf"` });
  }

  @Post(':token/request-code')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async requestCode(@Param('token') token: string, @Req() req: Request): Promise<DocumentSigningCodeResponseDto> {
    return await this.publicSigning.requestCode(token, signingRequestMeta(req));
  }

  @Post(':token/verify-code')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async verifyCode(
    @Param('token') token: string,
    @Body() dto: VerifyDocumentSigningCodeDto,
    @Req() req: Request,
  ): Promise<DocumentSigningConfirmationResponseDto> {
    return await this.publicSigning.verifyCode(token, dto.code, signingRequestMeta(req));
  }

  @Post(':token/sign')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async sign(
    @Param('token') token: string,
    @Body() dto: SignDocumentDto,
    @Req() req: Request,
  ): Promise<DocumentSigningResultDto> {
    return await this.publicSigning.sign(token, dto, signingRequestMeta(req));
  }

  @Post(':token/decline')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async decline(
    @Param('token') token: string,
    @Body() dto: DeclineDocumentDto,
    @Req() req: Request,
  ): Promise<DocumentSigningResultDto> {
    return await this.publicSigning.decline(token, dto, signingRequestMeta(req));
  }

  @Post(':token/paper')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(
    FileFieldsInterceptor(PAPER_UPLOAD_FILE_FIELDS, {
      limits: buildUploadLimits(DOCUMENT_UPLOAD_MAX_BYTES, { files: 3 }),
    }),
  )
  async paper(
    @Param('token') token: string,
    @UploadedFiles() files: PaperSignatureFiles | undefined,
    @Body() dto: PaperSignatureDto,
    @Req() req: Request,
  ): Promise<DocumentSigningResultDto> {
    return await this.publicSigning.paperUpload(token, files, dto, signingRequestMeta(req));
  }
}
