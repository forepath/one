import {
  DOCUMENT_UPLOAD_MAX_BYTES,
  DocumentPartyKind,
  type DocumentSigningCodeResponse,
  type DocumentSigningConfirmation,
  type DocumentSigningResult,
  type DocumentSigningSession,
} from '@decabill/documents-api';
import { getAuthenticatedUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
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
  ParseUUIDPipe,
  Post,
  Req,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';

import { PAPER_UPLOAD_FILE_FIELDS } from '../constants/document-signing.constants';
import {
  ConfirmDocumentSigningDto,
  DeclineDocumentDto,
  PaperSignatureDto,
  type PaperSignatureFiles,
  SignDocumentDto,
} from '../dto/document-signing.dto';
import { DocumentSigningAccountService } from '../services/signing/document-signing-account.service';
import type { AccountSigner } from '../types/document-signatures.types';
import { signingRequestMeta } from '../utils/document-signing.utils';

function customerSigner(req: RequestWithUser): AccountSigner {
  const user = getAuthenticatedUserFromRequest(req);

  return {
    userId: user.userId,
    sid: (req.user as { sid?: string } | undefined)?.sid,
    kind: DocumentPartyKind.CUSTOMER,
  };
}

/** Customers signing their documents (party of kind customer whose account is the caller). */
@SignedIn()
@Controller('documents')
export class DocumentSigningController {
  constructor(private readonly accountSigning: DocumentSigningAccountService) {}

  @Get(':id/signing')
  @RequireScopes('documents:read')
  @Header('Cache-Control', 'no-store')
  async session(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<DocumentSigningSession> {
    return await this.accountSigning.session(id, customerSigner(req), signingRequestMeta(req));
  }

  @Get(':id/signing/content')
  @RequireScopes('documents:read')
  @Header('Cache-Control', 'no-store')
  async content(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<StreamableFile> {
    const { number, pdf } = await this.accountSigning.content(id, customerSigner(req));

    return new StreamableFile(pdf, { type: 'application/pdf', disposition: `inline; filename="${number}.pdf"` });
  }

  @Post(':id/signing/request-code')
  @Unprotected('Only sends a code')
  @RequireScopes('documents:write')
  @HttpCode(HttpStatus.OK)
  async requestCode(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<DocumentSigningCodeResponse> {
    return await this.accountSigning.requestCode(id, customerSigner(req), signingRequestMeta(req));
  }

  @Post(':id/signing/confirm')
  @Unprotected('Only confirms who is signing')
  @RequireScopes('documents:write')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async confirm(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ConfirmDocumentSigningDto,
    @Req() req: RequestWithUser,
  ): Promise<DocumentSigningConfirmation> {
    return await this.accountSigning.confirm(id, customerSigner(req), dto, signingRequestMeta(req));
  }

  @Post(':id/signing/sign')
  @Unprotected('Everybody signs for themselves, and only once')
  @RequireScopes('documents:write')
  @HttpCode(HttpStatus.OK)
  async sign(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: SignDocumentDto,
    @Req() req: RequestWithUser,
  ): Promise<DocumentSigningResult> {
    return await this.accountSigning.sign(id, customerSigner(req), dto, signingRequestMeta(req));
  }

  @Post(':id/signing/decline')
  @Unprotected('Everybody declines for themselves, and only once')
  @RequireScopes('documents:write')
  @HttpCode(HttpStatus.OK)
  async decline(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: DeclineDocumentDto,
    @Req() req: RequestWithUser,
  ): Promise<DocumentSigningResult> {
    return await this.accountSigning.decline(id, customerSigner(req), dto, signingRequestMeta(req));
  }

  @Post(':id/signing/paper')
  @Unprotected('Everybody signs for themselves, and only once')
  @RequireScopes('documents:write')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(PAPER_UPLOAD_FILE_FIELDS, {
      limits: buildUploadLimits(DOCUMENT_UPLOAD_MAX_BYTES, { files: 3 }),
    }),
  )
  async paper(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UploadedFiles() files: PaperSignatureFiles | undefined,
    @Body() dto: PaperSignatureDto,
    @Req() req: RequestWithUser,
  ): Promise<DocumentSigningResult> {
    return await this.accountSigning.paperUpload(id, customerSigner(req), files, dto, signingRequestMeta(req));
  }
}
