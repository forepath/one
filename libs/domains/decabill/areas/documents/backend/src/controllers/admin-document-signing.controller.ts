import {
  DOCUMENT_UPLOAD_MAX_BYTES,
  DocumentPartyKind,
  type DocumentSigningCodeResponse,
  type DocumentSigningConfirmation,
  type DocumentSigningResult,
  type DocumentSigningSession,
} from '@decabill/documents-api';
import { getAuthenticatedUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import {
  isAdministrativeRole,
  RequireScopes,
  SignedIn,
  UserRole,
  UsersRoles,
} from '@forepath/shared/backend/util-access';
import { buildUploadLimits } from '@forepath/shared/backend/util-security';
import { Unprotected } from '@forepath/shared/backend/util-versions';
import {
  Body,
  Controller,
  ForbiddenException,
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
import { DocumentPaperService } from '../services/signing/document-paper.service';
import { DocumentSigningAccountService } from '../services/signing/document-signing-account.service';
import type { AccountSigner } from '../types/document-signatures.types';
import { signingRequestMeta } from '../utils/document-signing.utils';

/** Employees sign their own employee parties: admins / managers only (checked here; the scope is documents:write). */
function employeeSigner(req: RequestWithUser): AccountSigner {
  const user = getAuthenticatedUserFromRequest(req);

  if (!isAdministrativeRole(user.userRole)) {
    throw new ForbiddenException('Only employees sign in the administration');
  }

  return {
    userId: user.userId,
    sid: (req.user as { sid?: string } | undefined)?.sid,
    kind: DocumentPartyKind.EMPLOYEE,
  };
}

/** Employee signing (`My signatures`) and paper uploads on a signer's behalf. */
/**
 * Employees sign their own requests with documents:read / documents:write (not an admin scope); the admin / manager role
 * is checked in code (`requireEmployee`). The paper upload on a signer's behalf is a real admin route.
 */
@SignedIn()
@Controller('admin/billing/documents')
export class AdminDocumentSigningController {
  constructor(
    private readonly accountSigning: DocumentSigningAccountService,
    private readonly paper: DocumentPaperService,
  ) {}

  @Get(':id/signing')
  @RequireScopes('documents:read')
  @Header('Cache-Control', 'no-store')
  async session(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<DocumentSigningSession> {
    return await this.accountSigning.session(id, employeeSigner(req), signingRequestMeta(req));
  }

  @Get(':id/signing/content')
  @RequireScopes('documents:read')
  @Header('Cache-Control', 'no-store')
  async content(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<StreamableFile> {
    const { number, pdf } = await this.accountSigning.content(id, employeeSigner(req));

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
    return await this.accountSigning.requestCode(id, employeeSigner(req), signingRequestMeta(req));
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
    return await this.accountSigning.confirm(id, employeeSigner(req), dto, signingRequestMeta(req));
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
    return await this.accountSigning.sign(id, employeeSigner(req), dto, signingRequestMeta(req));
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
    return await this.accountSigning.decline(id, employeeSigner(req), dto, signingRequestMeta(req));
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
  async paperOwn(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UploadedFiles() files: PaperSignatureFiles | undefined,
    @Body() dto: PaperSignatureDto,
    @Req() req: RequestWithUser,
  ): Promise<DocumentSigningResult> {
    return await this.accountSigning.paperUpload(id, employeeSigner(req), files, dto, signingRequestMeta(req));
  }

  /** Paper signature of any signer uploaded by an employee (recorded as employee upload with the uploader). */
  @Post(':id/parties/:partyId/paper')
  @Unprotected('Only possible while the party has not signed')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @RequireScopes('documents:admin')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(PAPER_UPLOAD_FILE_FIELDS, {
      limits: buildUploadLimits(DOCUMENT_UPLOAD_MAX_BYTES, { files: 3 }),
    }),
  )
  async paperForParty(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('partyId', new ParseUUIDPipe({ version: '4' })) partyId: string,
    @UploadedFiles() files: PaperSignatureFiles | undefined,
    @Body() dto: PaperSignatureDto,
    @Req() req: RequestWithUser,
  ): Promise<DocumentSigningResult> {
    const user = getAuthenticatedUserFromRequest(req);

    return await this.paper.employeeUpload({
      documentId: id,
      partyId,
      uploaderUserId: user.userId,
      files,
      dto,
      meta: signingRequestMeta(req),
    });
  }
}
