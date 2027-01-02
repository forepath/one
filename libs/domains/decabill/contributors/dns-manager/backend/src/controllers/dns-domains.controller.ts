import { getAuthenticatedUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import {
  BadRequestException,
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
import { AddDnsCustomerZoneDto, AssignDnsDomainDto, DnsRecordDto } from '../dto/dns-manager.dto';
import { DnsDomainsService } from '../services/dns-domains.service';
import type { DnsAssignableServiceView, DnsDomainDetailView, DnsDomainListView } from '../types/dns-domains.types';
import type { DnsRecordView } from '../types/dns-records.types';

const uuid = new ParseUUIDPipe({ version: '4' });

/**
 * Domains page: the caller's own domains, independent of a service, and the subdomains of their services
 * (`dns:read`; changes `dns:write`). Records of subdomains are changed through the service's DNS routes.
 */
@SignedIn()
@Controller('contributor/addon/dns-manager')
export class DnsDomainsController {
  constructor(private readonly domains: DnsDomainsService) {}

  @RequireScopes('dns:read')
  @Get('zones')
  async list(@Req() req: RequestWithUser): Promise<DnsDomainListView> {
    return await this.domains.list(this.userId(req));
  }

  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Post('zones')
  async create(@Body() dto: AddDnsCustomerZoneDto, @Req() req: RequestWithUser): Promise<DnsDomainDetailView> {
    return await this.domains.create(this.userId(req), dto.name, dto.dnsAccountId);
  }

  @RequireScopes('dns:read')
  @Get('zones/:id')
  async get(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<DnsDomainDetailView> {
    return await this.domains.get(this.userId(req), id);
  }

  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Delete('zones/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<void> {
    await this.domains.delete(this.userId(req), id);
  }

  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Post('zones/:id/verify')
  @HttpCode(HttpStatus.OK)
  async verify(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<DnsDomainDetailView> {
    return await this.domains.verify(this.userId(req), id);
  }

  @RequireScopes('dns:read')
  @Get('zones/:id/records')
  async listRecords(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<DnsRecordView[]> {
    return await this.domains.listRecords(this.userId(req), id);
  }

  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Post('zones/:id/records')
  async createRecord(
    @Param('id', uuid) id: string,
    @Body() dto: DnsRecordDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsRecordView> {
    return await this.domains.createRecord(this.userId(req), id, dto);
  }

  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Put('zones/:id/records/:recordId')
  async updateRecord(
    @Param('id', uuid) id: string,
    @Param('recordId', DNS_RECORD_ID) recordId: string,
    @Body() dto: DnsRecordDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsRecordView> {
    return await this.domains.updateRecord(this.userId(req), id, recordId, dto);
  }

  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Delete('zones/:id/records/:recordId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteRecord(
    @Param('id', uuid) id: string,
    @Param('recordId', DNS_RECORD_ID) recordId: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    await this.domains.deleteRecord(this.userId(req), id, recordId);
  }

  /** The caller's services with the DNS add-on the domain is not assigned to yet. */
  @RequireScopes('dns:read')
  @Get('zones/:id/assignable-services')
  async listAssignableServices(
    @Param('id', uuid) id: string,
    @Req() req: RequestWithUser,
  ): Promise<DnsAssignableServiceView[]> {
    return await this.domains.listAssignableServices(this.userId(req), id);
  }

  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Post('zones/:id/services')
  async assign(
    @Param('id', uuid) id: string,
    @Body() dto: AssignDnsDomainDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsDomainDetailView> {
    return await this.domains.assign(this.userId(req), id, dto);
  }

  /** Takes the domain off a service; the domain and its records stay. */
  @RequireScopes('dns:write')
  @Throttle(DNS_MANAGER_WRITE_THROTTLE)
  @Delete('zones/:id/services/:grantId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async unassign(
    @Param('id', uuid) id: string,
    @Param('grantId', uuid) grantId: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    await this.domains.unassign(this.userId(req), id, grantId);
  }

  private userId(req: RequestWithUser): string {
    const { userId } = getAuthenticatedUserFromRequest(req);

    if (!userId) throw new BadRequestException('User not authenticated');

    return userId;
  }
}
