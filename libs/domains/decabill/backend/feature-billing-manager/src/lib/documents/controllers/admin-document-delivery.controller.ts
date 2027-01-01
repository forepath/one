import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { getMissingPatScopes, RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Body, Controller, ForbiddenException, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { IsIn, IsOptional } from 'class-validator';

import { DocumentDeliveryChannel } from '../../constants/document-delivery.constants';
import { DocumentDeliveryService, type SpooledDeliveryChannel } from '../../spooler/document-delivery.service';
import { SpoolDownloadService } from '../../spooler/spool-download.service';
import { mapSpoolJob, type SpoolJobResponseDto } from '../../spooler/spooler.dto';

/** Channel of the explicit Send action of a completed document. */
export class SendSignedDocumentDto {
  @IsOptional()
  @IsIn([DocumentDeliveryChannel.EMAIL, DocumentDeliveryChannel.LETTER])
  channel?: SpooledDeliveryChannel;
}

/** Which PDF of a document is printed through the spooler. */
export class SpoolSignedDocumentPdfDto {
  @IsOptional()
  @IsIn(['final', 'content'])
  document?: 'final' | 'content';
}

const UUID = new ParseUUIDPipe({ version: '4' });

/**
 * Delivery of completed documents: Send (spooler `document.send`, email to the customer routed via the `documents`
 * group, or a postal letter; claimed once) and spooled printouts (`print.signed_document`).
 */
@Controller('admin/billing/documents')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminDocumentDeliveryController {
  constructor(
    private readonly delivery: DocumentDeliveryService,
    private readonly spoolDownloads: SpoolDownloadService,
  ) {}

  /**
   * Sends the final signed PDF to the document's customer. Letters cost money: tokens also need `letters:admin`
   * (checked here because the channel is part of the body).
   */
  @Post(':id/deliver')
  @HttpCode(202)
  @RequireScopes('documents:admin')
  async send(
    @Param('id', UUID) id: string,
    @Body() dto: SendSignedDocumentDto,
    @Req() req: RequestWithUser,
  ): Promise<SpoolJobResponseDto> {
    const channel = dto?.channel ?? DocumentDeliveryChannel.EMAIL;
    const user = getUserFromRequest(req);

    if (
      channel === DocumentDeliveryChannel.LETTER &&
      (user.amr ?? []).includes('pat') &&
      getMissingPatScopes(user.scopes ?? [], ['letters:admin']).length > 0
    ) {
      throw new ForbiddenException('Sending letters requires the letters:admin scope');
    }

    const { job } = await this.delivery.spoolSignedDocument(id, channel, user.userId);

    return mapSpoolJob(job);
  }

  /** Spools the final (default) or content PDF; downloaded from the spooler once the job completed. */
  @Post(':id/pdf/spool')
  @HttpCode(202)
  @RequireScopes('documents:admin', 'spooler:admin')
  async spoolPdf(
    @Param('id', UUID) id: string,
    @Body() dto: SpoolSignedDocumentPdfDto,
    @Req() req: RequestWithUser,
  ): Promise<SpoolJobResponseDto> {
    return mapSpoolJob(
      await this.spoolDownloads.signedDocument(id, dto?.document ?? 'final', getUserFromRequest(req)?.userId),
    );
  }
}
