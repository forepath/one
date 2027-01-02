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
import { AddDnsCustomerZoneDto, CreateDnsGrantDto, DnsRecordDto, UpdateDnsGrantDto } from '../dto/dns-manager.dto';
import { DnsAssignmentsService } from '../services/dns-assignments.service';
import { DnsGrantsService } from '../services/dns-grants.service';
import { DnsManagerService } from '../services/dns-manager.service';
import type { DnsGrantView, DnsManagerOverview } from '../types/dns-manager.types';
import type { DnsRecordView } from '../types/dns-records.types';

const uuid = new ParseUUIDPipe({ version: '4' });
const ADMIN = { asAdmin: true } as const;

/** DNS Manager add-on in admin mode: always writable, plus grant management. */
@Controller('admin/billing/subscriptions/:subscriptionId/items/:itemId/dns-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('dns:admin')
export class AdminDnsManagerController {
  constructor(
    private readonly dnsManager: DnsManagerService,
    private readonly assignments: DnsAssignmentsService,
    private readonly grants: DnsGrantsService,
  ) {}

  @Get()
  async overview(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Req() req: RequestWithUser,
  ): Promise<DnsManagerOverview> {
    this.ensureAdmin(req);

    return await this.dnsManager.getOverview(subscriptionId, itemId, ADMIN);
  }

  @Post('grants')
  async createGrant(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Body() dto: CreateDnsGrantDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsGrantView> {
    this.ensureAdmin(req);

    return await this.grants.createGrantAsAdmin(subscriptionId, itemId, dto);
  }

  @Post('zones')
  async addCustomerZone(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Body() dto: AddDnsCustomerZoneDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsGrantView> {
    this.ensureAdmin(req);

    return await this.assignments.addCustomerZone(subscriptionId, itemId, dto, ADMIN);
  }

  @Post('grants/:grantId')
  async updateGrant(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Param('grantId', uuid) grantId: string,
    @Body() dto: UpdateDnsGrantDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsGrantView> {
    this.ensureAdmin(req);

    return await this.grants.updateGrantAccess(subscriptionId, itemId, grantId, dto.access);
  }

  @Delete('grants/:grantId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeGrant(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Param('grantId', uuid) grantId: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    this.ensureAdmin(req);
    await this.grants.removeGrant(subscriptionId, itemId, grantId, ADMIN);
  }

  @Get('grants/:grantId/records')
  async listRecords(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Param('grantId', uuid) grantId: string,
    @Req() req: RequestWithUser,
  ): Promise<DnsRecordView[]> {
    this.ensureAdmin(req);

    return await this.dnsManager.listRecords(subscriptionId, itemId, grantId, ADMIN);
  }

  @Post('grants/:grantId/records')
  async createRecord(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Param('grantId', uuid) grantId: string,
    @Body() dto: DnsRecordDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsRecordView> {
    this.ensureAdmin(req);

    return await this.dnsManager.createRecord(subscriptionId, itemId, grantId, dto, ADMIN);
  }

  @Put('grants/:grantId/records/:recordId')
  async updateRecord(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Param('grantId', uuid) grantId: string,
    @Param('recordId', DNS_RECORD_ID) recordId: string,
    @Body() dto: DnsRecordDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsRecordView> {
    this.ensureAdmin(req);

    return await this.dnsManager.updateRecord(subscriptionId, itemId, grantId, recordId, dto, ADMIN);
  }

  @Delete('grants/:grantId/records/:recordId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteRecord(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Param('grantId', uuid) grantId: string,
    @Param('recordId', DNS_RECORD_ID) recordId: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    this.ensureAdmin(req);
    await this.dnsManager.deleteRecord(subscriptionId, itemId, grantId, recordId, ADMIN);
  }

  private ensureAdmin(req: RequestWithUser): void {
    ensureAdmin(getUserFromRequest(req ?? ({} as RequestWithUser)));
  }
}
