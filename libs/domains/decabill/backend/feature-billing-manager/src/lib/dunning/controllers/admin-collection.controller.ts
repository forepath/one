import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  HttpCode,
} from '@nestjs/common';
import type { Response } from 'express';

import { CollectionCaseFileSpoolDto } from '../../spooler/spool-download.dto';
import { SpoolDownloadService } from '../../spooler/spool-download.service';
import { mapSpoolJob, type SpoolJobResponseDto } from '../../spooler/spooler.dto';
import {
  CloseCollectionCaseDto,
  CollectionCaseFileQueryDto,
  CollectionCaseListQueryDto,
  CollectionCaseNoteDto,
  RecordCollectionPayoutDto,
  type CollectionCaseResponseDto,
} from '../dto/dunning.dto';
import { CollectionService } from '../services/collection.service';
import { DunningViewService } from '../services/dunning-view.service';

function adminUserId(req: RequestWithUser | undefined): string {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  if (!userInfo.userId) {
    throw new BadRequestException('User not authenticated');
  }

  ensureAdmin(userInfo);

  return userInfo.userId;
}

/**
 * Collection handover (admins and managers; tokens need `collection:admin`): hand over invoices, follow the cases,
 * record payouts and outcomes, download case files. Handing a case over transfers debtor data to an agency, so the
 * scope is separate from `dunning:admin`.
 */
@Controller('admin/billing')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminCollectionController {
  constructor(
    private readonly collection: CollectionService,
    private readonly views: DunningViewService,
    private readonly spoolDownloads: SpoolDownloadService,
  ) {}

  @Get('collection/cases')
  @RequireScopes('collection:admin')
  async list(@Query() query: CollectionCaseListQueryDto, @Req() req?: RequestWithUser) {
    adminUserId(req);

    return { ...(await this.views.listCollectionCases(query)), availability: this.collection.availability() };
  }

  @Get('collection/cases/:caseId')
  @RequireScopes('collection:admin')
  async detail(
    @Param('caseId', new ParseUUIDPipe({ version: '4' })) caseId: string,
    @Req() req?: RequestWithUser,
  ): Promise<CollectionCaseResponseDto> {
    adminUserId(req);

    return await this.views.collectionCaseDetail(caseId);
  }

  @Post('invoices/:invoiceRefId/collection/handover')
  @RequireScopes('collection:admin')
  async handOver(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
  ): Promise<CollectionCaseResponseDto> {
    const collectionCase = await this.collection.handOver(invoiceRefId, adminUserId(req));

    return await this.views.collectionCaseDetail(collectionCase.id);
  }

  @Post('collection/cases/:caseId/retry')
  @RequireScopes('collection:admin')
  async retry(
    @Param('caseId', new ParseUUIDPipe({ version: '4' })) caseId: string,
    @Req() req?: RequestWithUser,
  ): Promise<CollectionCaseResponseDto> {
    await this.collection.retrySubmission(caseId, adminUserId(req));

    return await this.views.collectionCaseDetail(caseId);
  }

  @Post('collection/cases/:caseId/payouts')
  @RequireScopes('collection:admin')
  async payout(
    @Param('caseId', new ParseUUIDPipe({ version: '4' })) caseId: string,
    @Body() dto: RecordCollectionPayoutDto,
    @Req() req?: RequestWithUser,
  ): Promise<CollectionCaseResponseDto> {
    await this.collection.recordPayout(
      caseId,
      {
        amount: dto.amount,
        commission: dto.commission,
        occurredAt: dto.occurredAt,
        reference: dto.reference ?? null,
        note: dto.note ?? null,
      },
      adminUserId(req),
    );

    return await this.views.collectionCaseDetail(caseId);
  }

  @Post('collection/cases/:caseId/close')
  @RequireScopes('collection:admin')
  async close(
    @Param('caseId', new ParseUUIDPipe({ version: '4' })) caseId: string,
    @Body() dto: CloseCollectionCaseDto,
    @Req() req?: RequestWithUser,
  ): Promise<CollectionCaseResponseDto> {
    await this.collection.close(caseId, { outcome: dto.outcome, note: dto.note ?? null }, adminUserId(req));

    return await this.views.collectionCaseDetail(caseId);
  }

  @Post('collection/cases/:caseId/notes')
  @RequireScopes('collection:admin')
  async note(
    @Param('caseId', new ParseUUIDPipe({ version: '4' })) caseId: string,
    @Body() dto: CollectionCaseNoteDto,
    @Req() req?: RequestWithUser,
  ): Promise<CollectionCaseResponseDto> {
    await this.collection.addNote(caseId, dto.note, adminUserId(req));

    return await this.views.collectionCaseDetail(caseId);
  }

  /** Spools the case file (console); downloaded from the spooler once the job completed. */
  @Post('collection/cases/:caseId/file/spool')
  @RequireScopes('collection:admin', 'spooler:admin')
  @HttpCode(202)
  async spoolFile(
    @Param('caseId', new ParseUUIDPipe({ version: '4' })) caseId: string,
    @Body() dto: CollectionCaseFileSpoolDto,
    @Req() req?: RequestWithUser,
  ): Promise<SpoolJobResponseDto> {
    return mapSpoolJob(await this.spoolDownloads.collectionCaseFile(caseId, dto.kind ?? 'pdf', adminUserId(req)));
  }

  @Get('collection/cases/:caseId/file')
  @RequireScopes('collection:admin')
  async file(
    @Param('caseId', new ParseUUIDPipe({ version: '4' })) caseId: string,
    @Query() query: CollectionCaseFileQueryDto,
    @Req() req?: RequestWithUser,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    adminUserId(req);

    const kind = query.kind ?? 'pdf';
    const { fileName, content } = await this.collection.caseFile(caseId, kind);

    res?.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

    return new StreamableFile(content, { type: kind === 'pdf' ? 'application/pdf' : 'application/json' });
  }
}
