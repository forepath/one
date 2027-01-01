import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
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

import { AddDnsCustomerZoneDto, CreateDnsGrantDto, DnsRecordDto, UpdateDnsGrantDto } from '../dto/dns-manager.dto';
import {
  DnsManagerService,
  type DnsGrantView,
  type DnsManagerOverview,
  type DnsRecordView,
} from '../services/dns-manager.service';

import { DnsRecordIdPipe } from './dns-record-id.pipe';

const uuid = new ParseUUIDPipe({ version: '4' });
const ADMIN = { asAdmin: true } as const;

/** DNS Manager add-on in admin mode: always writable, plus grant management. */
@Controller('admin/billing/subscriptions/:subscriptionId/items/:itemId/dns-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('dns:admin')
export class AdminDnsManagerController {
  constructor(private readonly dnsManager: DnsManagerService) {}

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

    return await this.dnsManager.createGrantAsAdmin(subscriptionId, itemId, dto);
  }

  @Post('zones')
  async addCustomerZone(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Body() dto: AddDnsCustomerZoneDto,
    @Req() req: RequestWithUser,
  ): Promise<DnsGrantView> {
    this.ensureAdmin(req);

    return await this.dnsManager.addCustomerZone(subscriptionId, itemId, dto, ADMIN);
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

    return await this.dnsManager.updateGrantAccess(subscriptionId, itemId, grantId, dto.access);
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
    await this.dnsManager.removeGrant(subscriptionId, itemId, grantId, ADMIN);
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
    @Param('recordId', DnsRecordIdPipe) recordId: string,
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
    @Param('recordId', DnsRecordIdPipe) recordId: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    this.ensureAdmin(req);
    await this.dnsManager.deleteRecord(subscriptionId, itemId, grantId, recordId, ADMIN);
  }

  private ensureAdmin(req: RequestWithUser): void {
    ensureAdmin(getUserFromRequest(req ?? ({} as RequestWithUser)));
  }
}
