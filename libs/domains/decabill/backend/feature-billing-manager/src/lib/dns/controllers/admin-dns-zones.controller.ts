import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseBoolPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';

import { DNS_ZONE_KINDS, type DnsZoneKind } from '../constants/dns.constants';
import { CreateDnsZoneDto, SetDnsPlanZoneOffersDto, SetDnsZonePlanOffersDto, UpdateDnsZoneDto } from '../dto/dns.dto';
import type { DnsZoneEntity } from '../entities/dns-zone.entity';
import { DnsZonesService, type DnsProviderSummary } from '../services/dns-zones.service';

export interface DnsZoneResponseDto {
  id: string;
  name: string;
  kind: DnsZoneKind;
  providerType: string;
  providerZoneRef: string;
  status: DnsZoneEntity['status'];
  nameservers: string[];
  isServiceHostnameZone: boolean;
  allowCustomerSubdomains: boolean;
  ownerUserId: string | null;
  createdAtProvider: boolean;
  description: string | null;
  lastVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toDnsZoneResponse(zone: DnsZoneEntity): DnsZoneResponseDto {
  return {
    id: zone.id,
    name: zone.name,
    kind: zone.kind,
    providerType: zone.providerType,
    providerZoneRef: zone.providerZoneRef,
    status: zone.status,
    nameservers: zone.nameservers ?? [],
    isServiceHostnameZone: zone.isServiceHostnameZone,
    allowCustomerSubdomains: zone.allowCustomerSubdomains,
    ownerUserId: zone.ownerUserId,
    createdAtProvider: zone.createdAtProvider,
    description: zone.description,
    lastVerifiedAt: zone.lastVerifiedAt ? new Date(zone.lastVerifiedAt).toISOString() : null,
    createdAt: new Date(zone.createdAt).toISOString(),
    updatedAt: new Date(zone.updatedAt).toISOString(),
  };
}

/** Administration → Providers → DNS: providers, zones (platform / customer) and plan offers. */
@Controller('admin/billing/dns')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('dns:admin')
export class AdminDnsZonesController {
  constructor(private readonly zonesService: DnsZonesService) {}

  @Get('providers')
  listProviders(): DnsProviderSummary[] {
    return this.zonesService.listProviders();
  }

  @Get('zones')
  async listZones(@Query('kind') kind?: string, @Query('search') search?: string): Promise<DnsZoneResponseDto[]> {
    // A repeated query parameter arrives as an array: reject it instead of slicing it as a list.
    if (search !== undefined && typeof search !== 'string') {
      throw new BadRequestException('search must be a single value');
    }

    const zones = await this.zonesService.list({
      kind: (DNS_ZONE_KINDS as readonly string[]).includes(kind ?? '') ? (kind as DnsZoneKind) : undefined,
      // Narrowed in place: CodeQL does not carry the `undefined || string` outcome of the guard above.
      search: typeof search === 'string' ? search.slice(0, 200) : undefined,
    });

    return zones.map(toDnsZoneResponse);
  }

  @Get('zones/:id')
  async getZone(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<DnsZoneResponseDto> {
    return toDnsZoneResponse(await this.zonesService.get(id));
  }

  @Post('zones')
  async createZone(@Body() dto: CreateDnsZoneDto): Promise<DnsZoneResponseDto> {
    return toDnsZoneResponse(await this.zonesService.create(dto));
  }

  @Post('zones/:id')
  async updateZone(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateDnsZoneDto,
  ): Promise<DnsZoneResponseDto> {
    return toDnsZoneResponse(await this.zonesService.update(id, dto));
  }

  @Post('zones/:id/verify')
  async verifyZone(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<DnsZoneResponseDto> {
    return toDnsZoneResponse(await this.zonesService.verify(id));
  }

  @Delete('zones/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteZone(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Query('deleteAtProvider', new ParseBoolPipe({ optional: true })) deleteAtProvider?: boolean,
  ): Promise<void> {
    await this.zonesService.delete(id, { deleteAtProvider: deleteAtProvider === true });
  }

  @Get('zones/:id/plans')
  async getPlanOffers(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return await this.zonesService.getPlanOffers(id);
  }

  @Put('zones/:id/plans')
  async setPlanOffers(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: SetDnsZonePlanOffersDto,
  ) {
    return await this.zonesService.setPlanOffers(id, dto.offers);
  }

  /** Plan settings: the platform zones one plan offers (the way back of `zones/:id/plans`). */
  @Get('plans/:planId/zones')
  async getPlanZoneOffers(@Param('planId', new ParseUUIDPipe({ version: '4' })) planId: string) {
    return await this.zonesService.getPlanZoneOffers(planId);
  }

  @Put('plans/:planId/zones')
  async setPlanZoneOffers(
    @Param('planId', new ParseUUIDPipe({ version: '4' })) planId: string,
    @Body() dto: SetDnsPlanZoneOffersDto,
  ) {
    return await this.zonesService.setPlanZoneOffers(planId, dto.offers);
  }
}
