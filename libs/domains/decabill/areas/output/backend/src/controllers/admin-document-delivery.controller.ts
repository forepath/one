import { DOCUMENTS_ADMIN_SCOPE } from '@decabill/documents-api';
import {
  DeliverableDocumentType,
  DocumentDeliveryChannel,
  LETTERS_ADMIN_SCOPE,
  type SpoolJob,
  SPOOLER_ADMIN_SCOPE,
} from '@decabill/output-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { getMissingPatScopes, RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Unprotected } from '@forepath/shared/backend/util-versions';
import { Body, Controller, ForbiddenException, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';

import { PrintSignedDocumentDto } from '../dto/print-signed-document.dto';
import { SendSignedDocumentDto } from '../dto/send-signed-document.dto';
import { DocumentDeliveryService } from '../services/document-delivery.service';
import { SignedDocumentPrintsService } from '../services/signed-document-prints.service';
import { toSpoolJob } from '../utils/spool-jobs.utils';

const UUID = new ParseUUIDPipe({ version: '4' });

/** Sends and prints documents that people have signed. */
@Controller('admin/billing/documents')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminDocumentDeliveryController {
  constructor(
    private readonly delivery: DocumentDeliveryService,
    private readonly prints: SignedDocumentPrintsService,
  ) {}

  /** Letters cost money, so tokens need one more permission for them. The channel is only known here. */
  @Post(':id/deliver')
  @HttpCode(202)
  @RequireScopes(DOCUMENTS_ADMIN_SCOPE)
  @Unprotected('Sends a completed document, and only once')
  async send(
    @Param('id', UUID) id: string,
    @Body() dto: SendSignedDocumentDto,
    @Req() req: RequestWithUser,
  ): Promise<SpoolJob> {
    const channel = dto?.channel ?? DocumentDeliveryChannel.EMAIL;
    const { userId, amr, scopes } = getUserFromRequest(req);

    if (
      channel === DocumentDeliveryChannel.LETTER &&
      (amr ?? []).includes('pat') &&
      getMissingPatScopes(scopes ?? [], [LETTERS_ADMIN_SCOPE]).length > 0
    ) {
      throw new ForbiddenException('Sending letters requires the letters:admin scope');
    }

    const documentType = DeliverableDocumentType.SIGNED_DOCUMENT;

    return toSpoolJob(await this.delivery.send({ documentType, documentId: id, channel, adminUserId: userId }));
  }

  @Post(':id/pdf/spool')
  @HttpCode(202)
  @RequireScopes(DOCUMENTS_ADMIN_SCOPE, SPOOLER_ADMIN_SCOPE)
  @Unprotected('Only creates a PDF')
  async print(
    @Param('id', UUID) id: string,
    @Body() dto: PrintSignedDocumentDto,
    @Req() req: RequestWithUser,
  ): Promise<SpoolJob> {
    return toSpoolJob(await this.prints.print(id, dto?.document ?? 'final', getUserFromRequest(req).userId));
  }
}
