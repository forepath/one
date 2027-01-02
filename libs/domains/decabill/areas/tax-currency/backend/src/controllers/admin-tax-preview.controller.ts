import type { TaxPreviewResponse } from '@decabill/tax-currency-api';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Body, Controller, Post } from '@nestjs/common';

import { TaxPreviewRequestDto } from '../dto/tax-preview.dto';
import { TaxPreviewService } from '../services/tax-preview.service';

/** VAT for any customer, or the domestic VAT of the issuer without one. */
@Controller('admin/billing/tax')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('billing:admin')
export class AdminTaxPreviewController {
  constructor(private readonly previews: TaxPreviewService) {}

  @Post('preview')
  async previewTax(@Body() dto: TaxPreviewRequestDto): Promise<TaxPreviewResponse> {
    return await this.previews.preview(dto);
  }
}
