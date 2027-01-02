import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Body, Controller, Param, ParseUUIDPipe, Put, Req } from '@nestjs/common';

import { UpdateDocumentReferencesDto } from '../dto/customer-reference.dto';
import type { SubscriptionResponseDto } from '../dto/subscription-response.dto';
import { SubscriptionReferencesService } from '../services/subscription-references.service';
import { SubscriptionService } from '../services/subscription.service';

/** The customer's references of any subscription of the tenant (used by its future invoices). */
@Controller('admin/billing/subscriptions')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminSubscriptionReferencesController {
  constructor(
    private readonly subscriptionReferences: SubscriptionReferencesService,
    private readonly subscriptionService: SubscriptionService,
  ) {}

  @Put(':subscriptionId/references')
  @RequireScopes('subscriptions:admin')
  async update(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Body() dto: UpdateDocumentReferencesDto,
    @Req() req: RequestWithUser,
  ): Promise<SubscriptionResponseDto> {
    const row = await this.subscriptionReferences.update(subscriptionId, dto.customerReferences, {
      userId: getUserFromRequest(req).userId ?? null,
      isAdmin: true,
    });

    return (await this.subscriptionService.mapManyToResponses([row]))[0];
  }
}
