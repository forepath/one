import { getAuthenticatedUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import { buildUploadLimits } from '@forepath/shared/backend/util-security';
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

import { DOCUMENT_UPLOAD_MAX_BYTES, DocumentPartyKind } from '../constants/document.constants';
import {
  ConfirmDocumentSigningDto,
  DeclineDocumentDto,
  type DocumentSigningCodeResponseDto,
  type DocumentSigningConfirmationResponseDto,
  type DocumentSigningResultDto,
  type DocumentSigningSessionDto,
  PaperSignatureDto,
  type PaperSignatureFiles,
  SignDocumentDto,
} from '../dto/document-signing.dto';
import { type AccountSigner, DocumentSigningAccountService } from '../services/document-signing-account.service';
import { PAPER_UPLOAD_FILE_FIELDS, signingRequestMeta } from '../services/document-signing.utils';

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
  ): Promise<DocumentSigningSessionDto> {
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
  @RequireScopes('documents:write')
  @HttpCode(HttpStatus.OK)
  async requestCode(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<DocumentSigningCodeResponseDto> {
    return await this.accountSigning.requestCode(id, customerSigner(req), signingRequestMeta(req));
  }

  @Post(':id/signing/confirm')
  @RequireScopes('documents:write')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async confirm(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ConfirmDocumentSigningDto,
    @Req() req: RequestWithUser,
  ): Promise<DocumentSigningConfirmationResponseDto> {
    return await this.accountSigning.confirm(id, customerSigner(req), dto, signingRequestMeta(req));
  }

  @Post(':id/signing/sign')
  @RequireScopes('documents:write')
  @HttpCode(HttpStatus.OK)
  async sign(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: SignDocumentDto,
    @Req() req: RequestWithUser,
  ): Promise<DocumentSigningResultDto> {
    return await this.accountSigning.sign(id, customerSigner(req), dto, signingRequestMeta(req));
  }

  @Post(':id/signing/decline')
  @RequireScopes('documents:write')
  @HttpCode(HttpStatus.OK)
  async decline(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: DeclineDocumentDto,
    @Req() req: RequestWithUser,
  ): Promise<DocumentSigningResultDto> {
    return await this.accountSigning.decline(id, customerSigner(req), dto, signingRequestMeta(req));
  }

  @Post(':id/signing/paper')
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
  ): Promise<DocumentSigningResultDto> {
    return await this.accountSigning.paperUpload(id, customerSigner(req), files, dto, signingRequestMeta(req));
  }
}
