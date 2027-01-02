import { getAuthenticatedUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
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
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { DNS_MANAGER_WRITE_THROTTLE } from '../constants/dns-manager.constants';
import { DNS_RECORD_ID } from '../constants/dns-record-id.constants';
import {
  AddDnsCustomerZoneDto,
  ClaimDnsSubdomainDto,
  DnsRecordDto,
  SuggestDnsSubdomainDto,
} from '../dto/dns-manager.dto';
import { DnsAssignmentsService } from '../services/dns-assignments.service';
import { DnsGrantsService } from '../services/dns-grants.service';
import { DnsManagerService } from '../services/dns-manager.service';
import { DnsSubdomainsService } from '../services/dns-subdomains.service';
import type { DnsGrantView, DnsManagerOverview, DnsSubdomainSuggestion } from '../types/dns-manager.types';
import type { DnsRecordView } from '../types/dns-records.types';

const uuid = new ParseUUIDPipe({ version: '4' });

/** DNS Manager add-on (service tab) for the owning customer. */
@SignedIn()
@Controller('subscriptions/:subscriptionId/items/:itemId/dns-manager')
export class DnsManagerController {
  constructor(
    private readonly dnsManager: DnsManagerService,
    private readonly subdomains: DnsSubdomainsService,
    private readonly assignments: DnsAssignmentsService,
    private readonly grants: DnsGrantsService,
  ) {}

  @RequireScopes('dns:read')
  @Get()
  async overview(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Req() req: RequestWithUser,
  ): Promise<DnsManagerOverview> {
    return await this.dnsManager.getOverview(subscriptionId, itemId, this.actor(req));
  }

  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Post('subdomains')
  async claimSubdomain(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Body() dto: ClaimDnsSubdomainDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsGrantView> {
    return await this.subdomains.claimSubdomain(subscriptionId, itemId, dto, this.actor(req));
  }

  /** "Generate": a free label, held for this service; the subdomain is only created by `POST subdomains`. */
  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Post('subdomains/suggest')
  @HttpCode(HttpStatus.OK)
  async suggestSubdomain(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Body() dto: SuggestDnsSubdomainDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsSubdomainSuggestion> {
    return await this.subdomains.suggestSubdomain(subscriptionId, itemId, dto, this.actor(req));
  }

  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Post('zones')
  async addCustomerZone(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Body() dto: AddDnsCustomerZoneDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsGrantView> {
    return await this.assignments.addCustomerZone(subscriptionId, itemId, dto, this.actor(req));
  }

  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Delete('grants/:grantId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeGrant(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Param('grantId', uuid) grantId: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    await this.grants.removeGrant(subscriptionId, itemId, grantId, this.actor(req));
  }

  @RequireScopes('dns:read')
  @Get('grants/:grantId/records')
  async listRecords(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Param('grantId', uuid) grantId: string,
    @Req() req: RequestWithUser,
  ): Promise<DnsRecordView[]> {
    return await this.dnsManager.listRecords(subscriptionId, itemId, grantId, this.actor(req));
  }

  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Post('grants/:grantId/records')
  async createRecord(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Param('grantId', uuid) grantId: string,
    @Body() dto: DnsRecordDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsRecordView> {
    return await this.dnsManager.createRecord(subscriptionId, itemId, grantId, dto, this.actor(req));
  }

  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Put('grants/:grantId/records/:recordId')
  async updateRecord(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Param('grantId', uuid) grantId: string,
    @Param('recordId', DNS_RECORD_ID) recordId: string,
    @Body() dto: DnsRecordDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsRecordView> {
    return await this.dnsManager.updateRecord(subscriptionId, itemId, grantId, recordId, dto, this.actor(req));
  }

  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Delete('grants/:grantId/records/:recordId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteRecord(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Param('grantId', uuid) grantId: string,
    @Param('recordId', DNS_RECORD_ID) recordId: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    await this.dnsManager.deleteRecord(subscriptionId, itemId, grantId, recordId, this.actor(req));
  }

  private actor(req: RequestWithUser): { userId: string } {
    return { userId: getAuthenticatedUserFromRequest(req).userId ?? '' };
  }
}
