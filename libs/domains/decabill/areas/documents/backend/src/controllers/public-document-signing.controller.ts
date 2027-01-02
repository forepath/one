import {
  DOCUMENT_UPLOAD_MAX_BYTES,
  type DocumentSigningCodeResponse,
  type DocumentSigningConfirmation,
  type DocumentSigningResult,
  type DocumentSigningSession,
} from '@decabill/documents-api';
import { Public } from '@forepath/shared/backend/util-access';
import { buildUploadLimits } from '@forepath/shared/backend/util-security';
import { Unprotected } from '@forepath/shared/backend/util-versions';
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

import { PAPER_UPLOAD_FILE_FIELDS } from '../constants/document-signing.constants';
import { PUBLIC_DOCUMENT_SIGNING_THROTTLE } from '../constants/public-signing.constants';
import {
  DeclineDocumentDto,
  PaperSignatureDto,
  type PaperSignatureFiles,
  SignDocumentDto,
  VerifyDocumentSigningCodeDto,
} from '../dto/document-signing.dto';
import { PublicDocumentSigningService } from '../services/signing/public-document-signing.service';
import { signingRequestMeta } from '../utils/document-signing.utils';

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
  async session(@Param('token') token: string, @Req() req: Request): Promise<DocumentSigningSession> {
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
  @Unprotected('Only sends a code')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async requestCode(@Param('token') token: string, @Req() req: Request): Promise<DocumentSigningCodeResponse> {
    return await this.publicSigning.requestCode(token, signingRequestMeta(req));
  }

  @Post(':token/verify-code')
  @Unprotected('Only confirms who is signing')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async verifyCode(
    @Param('token') token: string,
    @Body() dto: VerifyDocumentSigningCodeDto,
    @Req() req: Request,
  ): Promise<DocumentSigningConfirmation> {
    return await this.publicSigning.verifyCode(token, dto.code, signingRequestMeta(req));
  }

  @Post(':token/sign')
  @Unprotected('Everybody signs for themselves, and only once')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async sign(
    @Param('token') token: string,
    @Body() dto: SignDocumentDto,
    @Req() req: Request,
  ): Promise<DocumentSigningResult> {
    return await this.publicSigning.sign(token, dto, signingRequestMeta(req));
  }

  @Post(':token/decline')
  @Unprotected('Everybody declines for themselves, and only once')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async decline(
    @Param('token') token: string,
    @Body() dto: DeclineDocumentDto,
    @Req() req: Request,
  ): Promise<DocumentSigningResult> {
    return await this.publicSigning.decline(token, dto, signingRequestMeta(req));
  }

  @Post(':token/paper')
  @Unprotected('Everybody signs for themselves, and only once')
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
  ): Promise<DocumentSigningResult> {
    return await this.publicSigning.paperUpload(token, files, dto, signingRequestMeta(req));
  }
}
