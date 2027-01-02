import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { DOMAIN_WRITE_THROTTLE } from '../constants/domain-manager.constants';
import {
  DomainContactsDto,
  DomainDnssecDto,
  DomainListQueryDto,
  DomainNameserversDto,
  DomainRetryDto,
  DomainSwitchDto,
} from '../dto/domain-manager.dto';
import { DomainChangesService } from '../services/domain-changes.service';
import { DomainContactsService } from '../services/domain-contacts.service';
import { DomainViewsService } from '../services/domain-views.service';
import { DomainsService } from '../services/domains.service';
import type { DomainActor } from '../types/domain-services.types';
import type { DomainContactView, DomainListView, DomainOperationView, DomainView } from '../types/domain-views.types';

const uuid = new ParseUUIDPipe({ version: '4' });

/** Domains and contacts of all customers for admins and managers (`domains:admin`, `domain_contacts:admin`). */
@Controller('admin/billing/contributor/addon/domain-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminDomainsController {
  constructor(
    private readonly domains: DomainsService,
    private readonly changes: DomainChangesService,
    private readonly views: DomainViewsService,
    private readonly contacts: DomainContactsService,
  ) {}

  @RequireScopes('domains:admin')
  @Get('domains')
  async list(@Query() query: DomainListQueryDto, @Req() req: RequestWithUser): Promise<DomainListView> {
    return await this.domains.list(this.actor(req), query);
  }

  @RequireScopes('domains:admin')
  @Get('domains/:id')
  async get(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<DomainView> {
    return await this.domains.get(this.actor(req), id);
  }

  @RequireScopes('domains:admin')
  @Get('domains/:id/operations')
  async listOperations(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<DomainOperationView[]> {
    return await this.domains.listOperations(this.actor(req), id);
  }

  @RequireScopes('domains:admin')
  @Get('subscriptions/:subscriptionId/domain')
  async getOfSubscription(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Req() req: RequestWithUser,
  ): Promise<DomainView> {
    return await this.domains.getOfSubscription(this.actor(req), subscriptionId);
  }

  @RequireScopes('domains:admin')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Put('domains/:id/nameservers')
  async setNameservers(
    @Param('id', uuid) id: string,
    @Body() dto: DomainNameserversDto,
    @Req() req: RequestWithUser,
  ): Promise<DomainView> {
    return await this.changes.setNameservers(this.actor(req), id, dto);
  }

  @RequireScopes('domains:admin')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Put('domains/:id/lock')
  async setLock(
    @Param('id', uuid) id: string,
    @Body() dto: DomainSwitchDto,
    @Req() req: RequestWithUser,
  ): Promise<DomainView> {
    return await this.changes.setLock(this.actor(req), id, dto.enabled);
  }

  @RequireScopes('domains:admin')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Put('domains/:id/privacy')
  async setPrivacy(
    @Param('id', uuid) id: string,
    @Body() dto: DomainSwitchDto,
    @Req() req: RequestWithUser,
  ): Promise<DomainView> {
    return await this.changes.setPrivacy(this.actor(req), id, dto.enabled);
  }

  @RequireScopes('domains:admin')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Put('domains/:id/dnssec')
  async setDnssec(
    @Param('id', uuid) id: string,
    @Body() dto: DomainDnssecDto,
    @Req() req: RequestWithUser,
  ): Promise<DomainView> {
    return await this.changes.setDnssec(this.actor(req), id, dto);
  }

  @RequireScopes('domains:admin')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Put('domains/:id/contacts')
  async setContacts(
    @Param('id', uuid) id: string,
    @Body() dto: DomainContactsDto,
    @Req() req: RequestWithUser,
  ): Promise<DomainView> {
    return await this.changes.setContacts(this.actor(req), id, dto);
  }

  @RequireScopes('domains:admin')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Post('domains/:id/renew')
  @HttpCode(HttpStatus.OK)
  async renew(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<DomainView> {
    return await this.changes.renew(this.actor(req), id);
  }

  @RequireScopes('domains:admin')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Post('domains/:id/retry')
  @HttpCode(HttpStatus.OK)
  async retry(
    @Param('id', uuid) id: string,
    @Body() dto: DomainRetryDto,
    @Req() req: RequestWithUser,
  ): Promise<DomainView> {
    return await this.changes.retry(this.actor(req), id, dto);
  }

  @RequireScopes('domains:admin')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Post('domains/:id/refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<DomainView> {
    return await this.domains.refresh(this.actor(req), id);
  }

  @RequireScopes('domains:admin')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Post('domains/:id/verification-email')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resendVerification(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<void> {
    await this.changes.resendVerification(this.actor(req), id);
  }

  @RequireScopes('domain_contacts:admin')
  @Get('contacts')
  async listContacts(@Req() req: RequestWithUser): Promise<DomainContactView[]> {
    this.actor(req);

    return await this.views.withOwnerEmails(await this.contacts.list());
  }

  private actor(req: RequestWithUser): DomainActor {
    const user = getUserFromRequest(req);

    ensureAdmin(user);

    return { asAdmin: true, actorUserId: user.userId };
  }
}
