import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';

import type { InvoiceDunningResponseDto } from '../dto/dunning.dto';
import { DunningViewService } from '../services/dunning-view.service';
import { DunningService } from '../services/dunning.service';

/** Customers: dunning state, charges and notices of their own invoices (read-only). */
@SignedIn()
@Controller('invoices')
export class DunningCustomerController {
  constructor(
    private readonly views: DunningViewService,
    private readonly dunning: DunningService,
  ) {}

  @RequireScopes('invoices:read')
  @Get('ref/:invoiceRefId/dunning')
  async invoiceDunning(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InvoiceDunningResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.views.customerInvoiceView(invoiceRefId, userInfo.userId);
  }

  @RequireScopes('invoices:read')
  @Get('ref/:invoiceRefId/dunning-notices/:noticeId/pdf')
  async noticePdf(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Param('noticeId', new ParseUUIDPipe({ version: '4' })) noticeId: string,
    @Req() req?: RequestWithUser,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    // Ownership: the invoice must be the customer's, and the notice must belong to it.
    await this.views.customerInvoiceView(invoiceRefId, userInfo.userId);

    const { notice, content } = await this.dunning.noticePdf(noticeId, userInfo.userId);

    if (notice.invoiceId !== invoiceRefId) {
      throw new NotFoundException('Dunning notice not found');
    }

    res?.setHeader('Content-Disposition', `attachment; filename="${notice.number}.pdf"`);

    return new StreamableFile(content, { type: 'application/pdf' });
  }
}
