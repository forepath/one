import type { TaxPreviewResponse } from '@decabill/tax-currency-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { BadRequestException, Body, Controller, Post, Req } from '@nestjs/common';

import { TaxPreviewRequestDto } from '../dto/tax-preview.dto';
import { TaxPreviewService } from '../services/tax-preview.service';

/** VAT for the signed-in customer, before something is ordered. */
@SignedIn()
@Controller('pricing')
@RequireScopes('catalog:read')
export class TaxPreviewController {
  constructor(private readonly previews: TaxPreviewService) {}

  @Post('tax-preview')
  async taxPreview(@Body() dto: TaxPreviewRequestDto, @Req() req?: RequestWithUser): Promise<TaxPreviewResponse> {
    const { userId } = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!userId) throw new BadRequestException('User not authenticated');

    return await this.previews.preview({ userId, lineItems: dto.lineItems });
  }
}
