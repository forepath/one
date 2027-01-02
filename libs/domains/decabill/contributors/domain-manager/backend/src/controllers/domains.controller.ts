import { getAuthenticatedUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireInteractiveSession, RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import {
  Body,
  Controller,
  Delete,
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

import { DOMAIN_CHECK_THROTTLE, DOMAIN_WRITE_THROTTLE } from '../constants/domain-manager.constants';
import { DomainAuthCodeDto } from '../dto/domain-auth-code.dto';
import {
  DomainCheckDto,
  DomainContactInputDto,
  DomainContactsDto,
  DomainDnssecDto,
  DomainListQueryDto,
  DomainNameserversDto,
  DomainRetryDto,
  DomainSwitchDto,
} from '../dto/domain-manager.dto';
import { DomainChangesService } from '../services/domain-changes.service';
import { DomainContactsService } from '../services/domain-contacts.service';
import { DomainSearchService } from '../services/domain-search.service';
import { DomainsService } from '../services/domains.service';
import type { DomainActor } from '../types/domain-services.types';
import type {
  ConnectableDomainView,
  DomainCheckView,
  DomainContactView,
  DomainListView,
  DomainOperationView,
  DomainPlanView,
  DomainTldView,
  DomainView,
} from '../types/domain-views.types';

const uuid = new ParseUUIDPipe({ version: '4' });

/** The caller's domains and contacts (`domains:*`, `domain_contacts:*`). Orders go through the normal order routes. */
@SignedIn()
@Controller('contributor/addon/domain-manager')
export class DomainsController {
  constructor(
    private readonly domains: DomainsService,
    private readonly search: DomainSearchService,
    private readonly changes: DomainChangesService,
    private readonly contacts: DomainContactsService,
  ) {}

  @RequireScopes('domains:read')
  @Get('plans')
  async listPlans(): Promise<DomainPlanView[]> {
    return await this.search.listPlans();
  }

  @RequireScopes('domains:read')
  @Get('plans/:planId/tlds')
  async listTlds(@Param('planId', uuid) planId: string): Promise<DomainTldView[]> {
    return await this.search.listTlds(planId);
  }

  @RequireScopes('domains:read')
  @Throttle(DOMAIN_CHECK_THROTTLE)
  @Post('check')
  @HttpCode(HttpStatus.OK)
  async check(@Body() dto: DomainCheckDto, @Req() req: RequestWithUser): Promise<DomainCheckView[]> {
    return await this.search.check(this.userId(req), dto);
  }

  @RequireScopes('domains:read')
  @Throttle(DOMAIN_CHECK_THROTTLE)
  @Get('accounts/:accountId/domains')
  async listConnectable(
    @Param('accountId', uuid) accountId: string,
    @Req() req: RequestWithUser,
  ): Promise<ConnectableDomainView[]> {
    return await this.search.listConnectable(this.userId(req), accountId);
  }

  @RequireScopes('domains:read')
  @Get('domains')
  async list(@Query() query: DomainListQueryDto, @Req() req: RequestWithUser): Promise<DomainListView> {
    return await this.domains.list(this.actor(req), query);
  }

  @RequireScopes('domains:read')
  @Get('domains/:id')
  async get(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<DomainView> {
    return await this.domains.get(this.actor(req), id);
  }

  @RequireScopes('domains:read')
  @Get('domains/:id/operations')
  async listOperations(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<DomainOperationView[]> {
    return await this.domains.listOperations(this.actor(req), id);
  }

  @RequireScopes('domains:read')
  @Get('subscriptions/:subscriptionId/domain')
  async getOfSubscription(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Req() req: RequestWithUser,
  ): Promise<DomainView> {
    return await this.domains.getOfSubscription(this.actor(req), subscriptionId);
  }

  @RequireScopes('domains:write')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Put('domains/:id/nameservers')
  async setNameservers(
    @Param('id', uuid) id: string,
    @Body() dto: DomainNameserversDto,
    @Req() req: RequestWithUser,
  ): Promise<DomainView> {
    return await this.changes.setNameservers(this.actor(req), id, dto);
  }

  @RequireScopes('domains:write')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Put('domains/:id/lock')
  async setLock(
    @Param('id', uuid) id: string,
    @Body() dto: DomainSwitchDto,
    @Req() req: RequestWithUser,
  ): Promise<DomainView> {
    return await this.changes.setLock(this.actor(req), id, dto.enabled);
  }

  @RequireScopes('domains:write')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Put('domains/:id/privacy')
  async setPrivacy(
    @Param('id', uuid) id: string,
    @Body() dto: DomainSwitchDto,
    @Req() req: RequestWithUser,
  ): Promise<DomainView> {
    return await this.changes.setPrivacy(this.actor(req), id, dto.enabled);
  }

  @RequireScopes('domains:write')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Put('domains/:id/dnssec')
  async setDnssec(
    @Param('id', uuid) id: string,
    @Body() dto: DomainDnssecDto,
    @Req() req: RequestWithUser,
  ): Promise<DomainView> {
    return await this.changes.setDnssec(this.actor(req), id, dto);
  }

  @RequireScopes('domains:write')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Put('domains/:id/contacts')
  async setContacts(
    @Param('id', uuid) id: string,
    @Body() dto: DomainContactsDto,
    @Req() req: RequestWithUser,
  ): Promise<DomainView> {
    return await this.changes.setContacts(this.actor(req), id, dto);
  }

  @RequireScopes('domains:write')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Post('domains/:id/renew')
  @HttpCode(HttpStatus.OK)
  async renew(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<DomainView> {
    return await this.changes.renew(this.actor(req), id);
  }

  @RequireScopes('domains:write')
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

  @RequireScopes('domains:write')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Post('domains/:id/refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<DomainView> {
    return await this.domains.refresh(this.actor(req), id);
  }

  @RequireScopes('domains:write')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Post('domains/:id/verification-email')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resendVerification(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<void> {
    await this.changes.resendVerification(this.actor(req), id);
  }

  /** Only in a signed-in console session: never with an access token or by an AI client. */
  @RequireInteractiveSession()
  @RequireScopes('domains:write')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Post('domains/:id/auth-code')
  @HttpCode(HttpStatus.OK)
  async revealAuthCode(
    @Param('id', uuid) id: string,
    @Body() dto: DomainAuthCodeDto,
    @Req() req: RequestWithUser,
  ): Promise<{ authCode: string }> {
    const principal = { userId: this.userId(req), sid: req.user?.sid };

    return await this.changes.revealAuthCode(this.actor(req), principal, id, dto);
  }

  @RequireScopes('domain_contacts:read')
  @Get('contacts')
  async listContacts(@Req() req: RequestWithUser): Promise<DomainContactView[]> {
    return await this.contacts.list(this.userId(req));
  }

  @RequireScopes('domain_contacts:read')
  @Get('contacts/:id')
  async getContact(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<DomainContactView> {
    return await this.contacts.get(this.userId(req), id);
  }

  @RequireScopes('domain_contacts:write')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Post('contacts')
  async createContact(@Body() dto: DomainContactInputDto, @Req() req: RequestWithUser): Promise<DomainContactView> {
    return await this.contacts.create(this.userId(req), dto);
  }

  @RequireScopes('domain_contacts:write')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Put('contacts/:id')
  async updateContact(
    @Param('id', uuid) id: string,
    @Body() dto: DomainContactInputDto,
    @Req() req: RequestWithUser,
  ): Promise<DomainContactView> {
    return await this.contacts.update(this.userId(req), id, dto);
  }

  @RequireScopes('domain_contacts:write')
  @Throttle(DOMAIN_WRITE_THROTTLE)
  @Delete('contacts/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteContact(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<void> {
    await this.contacts.delete(this.userId(req), id);
  }

  private userId(req: RequestWithUser): string {
    return getAuthenticatedUserFromRequest(req).userId;
  }

  private actor(req: RequestWithUser): DomainActor {
    return { userId: this.userId(req) };
  }
}
