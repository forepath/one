import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
  HttpCode,
} from '@nestjs/common';
import type { Response } from 'express';

import { DocumentDeliveryChannel } from '../../constants/document-delivery.constants';
import { SpoolDownloadService } from '../../spooler/spool-download.service';
import { mapSpoolJob, type SpoolJobResponseDto } from '../../spooler/spooler.dto';
import {
  DunningCaseListQueryDto,
  IssueDunningNoticeDto,
  MarkDunningNoticeSentDto,
  PauseDunningDto,
  ReleaseDunningProposalsDto,
  SetCustomerDunningBlockDto,
  UpdateDunningLevelsDto,
  WaiveDunningChargesDto,
  type InvoiceDunningResponseDto,
} from '../dto/dunning.dto';
import { CollectionService } from '../services/collection.service';
import { DunningConfigService } from '../services/dunning-config.service';
import { DunningLevelsService } from '../services/dunning-levels.service';
import { DunningViewService } from '../services/dunning-view.service';
import { DunningService } from '../services/dunning.service';

function adminUserId(req: RequestWithUser | undefined): string {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  if (!userInfo.userId) {
    throw new BadRequestException('User not authenticated');
  }

  ensureAdmin(userInfo);

  return userInfo.userId;
}

/**
 * Dunning administration (admins and managers; tokens need `dunning:admin`): levels, cases and proposals, notices,
 * pause / resume, waiving charges and excluding customers. Everything is scoped to the current tenant.
 */
@Controller('admin/billing')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminDunningController {
  constructor(
    private readonly dunning: DunningService,
    private readonly levels: DunningLevelsService,
    private readonly views: DunningViewService,
    private readonly config: DunningConfigService,
    private readonly collection: CollectionService,
    private readonly spoolDownloads: SpoolDownloadService,
  ) {}

  /** Tenant dunning setup at a glance (modes, interest rule, thresholds, collection availability). */
  @Get('dunning/overview')
  @RequireScopes('dunning:admin')
  async overview(@Req() req?: RequestWithUser) {
    adminUserId(req);

    const dunningConfig = this.config.getDunningConfig();
    const collectionConfig = this.config.getCollectionConfig();

    return {
      mode: dunningConfig.mode,
      minAmount: dunningConfig.minAmount,
      interestRule: dunningConfig.interest.rule,
      flatFeeBusiness: dunningConfig.flatFeeBusiness,
      orderBlockThreshold: String(dunningConfig.orderBlockThreshold),
      suspensionThreshold: String(dunningConfig.suspensionThreshold),
      collection: {
        mode: collectionConfig.mode,
        graceDays: collectionConfig.graceDays,
        ...this.collection.availability(),
      },
      levels: await this.levels.view(),
    };
  }

  @Get('dunning/levels')
  @RequireScopes('dunning:admin')
  async getLevels(@Req() req?: RequestWithUser) {
    adminUserId(req);

    return await this.levels.view();
  }

  @Put('dunning/levels')
  @RequireScopes('dunning:admin')
  async replaceLevels(@Body() dto: UpdateDunningLevelsDto, @Req() req?: RequestWithUser) {
    adminUserId(req);

    return await this.levels.replace(
      dto.levels.map((level) => ({
        name: level.name,
        daysAfterPrevious: level.daysAfterPrevious,
        paymentDeadlineDays: level.paymentDeadlineDays,
        costReimbursement: level.costReimbursement ?? 0,
        introText: level.introText ?? null,
        closingText: level.closingText ?? null,
        translations: level.translations ? { ...level.translations } : null,
      })),
    );
  }

  @Delete('dunning/levels')
  @RequireScopes('dunning:admin')
  async resetLevels(@Req() req?: RequestWithUser) {
    adminUserId(req);

    return await this.levels.reset();
  }

  /** Cases (`view=due` lists the proposals: active cases whose next step is due). */
  @Get('dunning/cases')
  @RequireScopes('dunning:admin')
  async listCases(@Query() query: DunningCaseListQueryDto, @Req() req?: RequestWithUser) {
    adminUserId(req);

    return await this.views.listCases(query);
  }

  /** Releases proposals: issues the next notice of every listed invoice. */
  @Post('dunning/release')
  @RequireScopes('dunning:admin')
  async release(@Body() dto: ReleaseDunningProposalsDto, @Req() req?: RequestWithUser) {
    const actorUserId = adminUserId(req);

    return {
      results: await this.dunning.releaseProposals(dto.invoiceIds, { actorUserId, channel: dto.channel ?? 'email' }),
    };
  }

  @Get('invoices/:invoiceRefId/dunning')
  @RequireScopes('dunning:admin')
  async invoiceDunning(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InvoiceDunningResponseDto> {
    adminUserId(req);

    return await this.views.adminInvoiceView(invoiceRefId);
  }

  /**
   * Issues the next notice now (also before it is due) and emails it; `channel: none` issues without sending (send it
   * as a letter afterwards with `send-letter`).
   */
  @Post('invoices/:invoiceRefId/dunning/notices')
  @RequireScopes('dunning:admin')
  async issueNotice(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Body() dto: IssueDunningNoticeDto,
    @Req() req?: RequestWithUser,
  ): Promise<InvoiceDunningResponseDto> {
    const actorUserId = adminUserId(req);

    await this.dunning.issueNextNotice(invoiceRefId, {
      actorUserId,
      channel: dto?.channel ?? 'email',
      expectedLevel: dto?.expectedLevel,
    });

    return await this.views.adminInvoiceView(invoiceRefId);
  }

  @Post('invoices/:invoiceRefId/dunning/pause')
  @RequireScopes('dunning:admin')
  async pause(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Body() dto: PauseDunningDto,
    @Req() req?: RequestWithUser,
  ): Promise<InvoiceDunningResponseDto> {
    const actorUserId = adminUserId(req);

    await this.dunning.pause(invoiceRefId, { until: dto?.until ?? null, reason: dto?.reason ?? null, actorUserId });

    return await this.views.adminInvoiceView(invoiceRefId);
  }

  @Post('invoices/:invoiceRefId/dunning/resume')
  @RequireScopes('dunning:admin')
  async resume(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InvoiceDunningResponseDto> {
    const actorUserId = adminUserId(req);

    await this.dunning.resume(invoiceRefId, actorUserId);

    return await this.views.adminInvoiceView(invoiceRefId);
  }

  @Post('invoices/:invoiceRefId/dunning/waive')
  @RequireScopes('dunning:admin')
  async waive(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Body() dto: WaiveDunningChargesDto,
    @Req() req?: RequestWithUser,
  ): Promise<InvoiceDunningResponseDto> {
    const actorUserId = adminUserId(req);

    await this.dunning.waiveCharges(invoiceRefId, { note: dto?.note ?? null, actorUserId });

    return await this.views.adminInvoiceView(invoiceRefId);
  }

  /** Emails an issued notice that was not sent yet (spooled). */
  @Post('dunning/notices/:noticeId/send')
  @RequireScopes('dunning:admin')
  async sendNotice(
    @Param('noticeId', new ParseUUIDPipe({ version: '4' })) noticeId: string,
    @Req() req?: RequestWithUser,
  ) {
    const { job } = await this.dunning.sendNotice(noticeId, DocumentDeliveryChannel.EMAIL, adminUserId(req));

    return { noticeId, spoolJobId: job.id };
  }

  /** Sends an issued notice as a physical letter (spooled). Letters cost money: tokens also need `letters:admin`. */
  @Post('dunning/notices/:noticeId/send-letter')
  @RequireScopes('dunning:admin', 'letters:admin')
  async sendNoticeLetter(
    @Param('noticeId', new ParseUUIDPipe({ version: '4' })) noticeId: string,
    @Req() req?: RequestWithUser,
  ) {
    const { job } = await this.dunning.sendNotice(noticeId, DocumentDeliveryChannel.LETTER, adminUserId(req));

    return { noticeId, spoolJobId: job.id };
  }

  @Post('dunning/notices/:noticeId/mark-sent')
  @RequireScopes('dunning:admin')
  async markNoticeSent(
    @Param('noticeId', new ParseUUIDPipe({ version: '4' })) noticeId: string,
    @Body() dto: MarkDunningNoticeSentDto,
    @Req() req?: RequestWithUser,
  ) {
    const actorUserId = adminUserId(req);
    const notice = await this.dunning.markNoticeSent(noticeId, dto?.sentAt, actorUserId);

    return this.views.noticeResponse(notice, false);
  }

  /** Spools the notice PDF (console); downloaded from the spooler once the job completed. */
  @Post('dunning/notices/:noticeId/pdf/spool')
  @RequireScopes('dunning:admin', 'spooler:admin')
  @HttpCode(202)
  async spoolNoticePdf(
    @Param('noticeId', new ParseUUIDPipe({ version: '4' })) noticeId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SpoolJobResponseDto> {
    return mapSpoolJob(await this.spoolDownloads.dunningNotice(noticeId, adminUserId(req)));
  }

  @Get('dunning/notices/:noticeId/pdf')
  @RequireScopes('dunning:admin')
  async noticePdf(
    @Param('noticeId', new ParseUUIDPipe({ version: '4' })) noticeId: string,
    @Req() req?: RequestWithUser,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    adminUserId(req);

    const { notice, content } = await this.dunning.noticePdf(noticeId);

    res?.setHeader('Content-Disposition', `attachment; filename="${notice.number}.pdf"`);

    return new StreamableFile(content, { type: 'application/pdf' });
  }

  /** Excludes a customer from dunning (or includes them again). */
  @Put('dunning/customers/:userId/block')
  @RequireScopes('dunning:admin')
  async setCustomerBlock(
    @Param('userId', new ParseUUIDPipe({ version: '4' })) userId: string,
    @Body() dto: SetCustomerDunningBlockDto,
    @Req() req?: RequestWithUser,
  ) {
    const actorUserId = adminUserId(req);

    await this.dunning.setCustomerBlocked(userId, dto.blocked, actorUserId);

    return { userId, dunningBlocked: dto.blocked };
  }
}
