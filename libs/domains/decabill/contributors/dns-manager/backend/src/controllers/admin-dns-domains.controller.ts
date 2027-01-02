import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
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

import { DNS_RECORD_ID } from '../constants/dns-record-id.constants';
import { AdminAssignDnsDomainDto, DnsRecordDto } from '../dto/dns-manager.dto';
import { AdminDnsDomainsService } from '../services/admin-dns-domains.service';
import type { DnsAdminZoneView, DnsAssignableServiceView } from '../types/dns-domains.types';
import type { DnsRecordView } from '../types/dns-records.types';

const uuid = new ParseUUIDPipe({ version: '4' });

/**
 * Zone details for admins and managers (Administration → Providers → DNS): customer, services and subdomains of a
 * zone; records and assignments of customer domains. The zones themselves are managed at `admin/billing/dns/zones`.
 */
@Controller('admin/billing/contributor/addon/dns-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('dns:admin')
export class AdminDnsDomainsController {
  constructor(private readonly domains: AdminDnsDomainsService) {}

  @Get('zones/:id')
  async get(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<DnsAdminZoneView> {
    this.ensureAdmin(req);

    return await this.domains.get(id);
  }

  @Get('zones/:id/records')
  async listRecords(@Param('id', uuid) id: string, @Req() req: RequestWithUser): Promise<DnsRecordView[]> {
    this.ensureAdmin(req);

    return await this.domains.listRecords(id);
  }

  @Post('zones/:id/records')
  async createRecord(
    @Param('id', uuid) id: string,
    @Body() dto: DnsRecordDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsRecordView> {
    this.ensureAdmin(req);

    return await this.domains.createRecord(id, dto);
  }

  @Put('zones/:id/records/:recordId')
  async updateRecord(
    @Param('id', uuid) id: string,
    @Param('recordId', DNS_RECORD_ID) recordId: string,
    @Body() dto: DnsRecordDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsRecordView> {
    this.ensureAdmin(req);

    return await this.domains.updateRecord(id, recordId, dto);
  }

  @Delete('zones/:id/records/:recordId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteRecord(
    @Param('id', uuid) id: string,
    @Param('recordId', DNS_RECORD_ID) recordId: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    this.ensureAdmin(req);
    await this.domains.deleteRecord(id, recordId);
  }

  /** Services of the domain's customer with the DNS add-on it is not assigned to yet. */
  @Get('zones/:id/assignable-services')
  async listAssignableServices(
    @Param('id', uuid) id: string,
    @Req() req: RequestWithUser,
  ): Promise<DnsAssignableServiceView[]> {
    this.ensureAdmin(req);

    return await this.domains.listAssignableServices(id);
  }

  @Post('zones/:id/services')
  async assign(
    @Param('id', uuid) id: string,
    @Body() dto: AdminAssignDnsDomainDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsAdminZoneView> {
    this.ensureAdmin(req);

    return await this.domains.assign(id, dto);
  }

  @Delete('zones/:id/services/:grantId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async unassign(
    @Param('id', uuid) id: string,
    @Param('grantId', uuid) grantId: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    this.ensureAdmin(req);
    await this.domains.unassign(id, grantId);
  }

  private ensureAdmin(req: RequestWithUser): void {
    ensureAdmin(getUserFromRequest(req ?? ({} as RequestWithUser)));
  }
}
