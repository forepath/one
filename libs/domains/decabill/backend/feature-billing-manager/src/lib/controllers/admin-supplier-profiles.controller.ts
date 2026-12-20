import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';

import {
  CreateAdminSupplierProfileDto,
  SupplierProfileFieldsDto,
  type AdminSupplierProfileDetailDto,
  type PaginatedAdminSupplierProfilesResponseDto,
} from '../dto/admin-supplier-profile.dto';
import { AddSupplierProfileCustomDataDto, UpdateSupplierProfileCustomDataDto } from '../dto/admin-supplier-profile.dto';
import type { ProfileTrustScoreResponseDto } from '../dto/customer-trust-score.dto';
import type { SupplierProfileOverviewDto } from '../dto/profile-overview.dto';
import { ProfileOverviewService } from '../services/profile-overview.service';
import { SupplierProfilesAdminService } from '../services/supplier-profiles-admin.service';

@Controller('admin/billing/supplier-profiles')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('supplier_profile:admin')
export class AdminSupplierProfilesController {
  constructor(
    private readonly supplierProfilesAdminService: SupplierProfilesAdminService,
    private readonly profileOverviewService: ProfileOverviewService,
  ) {}

  @Get()
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
  ): Promise<PaginatedAdminSupplierProfilesResponseDto> {
    return await this.supplierProfilesAdminService.list(limit ?? 10, offset ?? 0, search);
  }

  @Get(':id')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<AdminSupplierProfileDetailDto> {
    return await this.supplierProfilesAdminService.getById(id);
  }

  /** Context of the supplier for the admin detail page (trust snapshot, related counts). */
  @Get(':id/overview')
  async overview(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<SupplierProfileOverviewDto> {
    return await this.profileOverviewService.supplierOverview(id);
  }

  @Get(':id/trust-score')
  async getTrustScore(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<ProfileTrustScoreResponseDto> {
    return await this.profileOverviewService.supplierTrustScore(id);
  }

  @Post(':id/trust-score/recompute')
  async recomputeTrustScore(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<ProfileTrustScoreResponseDto> {
    return await this.profileOverviewService.supplierTrustScore(id, true);
  }

  @Post()
  async create(@Body() dto: CreateAdminSupplierProfileDto): Promise<AdminSupplierProfileDetailDto> {
    return await this.supplierProfilesAdminService.create(dto);
  }

  @Post(':id')
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: SupplierProfileFieldsDto,
  ): Promise<AdminSupplierProfileDetailDto> {
    return await this.supplierProfilesAdminService.update(id, dto);
  }

  @Post(':id/vat-id/revalidate')
  async revalidateVatId(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<AdminSupplierProfileDetailDto> {
    return await this.supplierProfilesAdminService.revalidateVatId(id);
  }

  @Post(':id/vat-id/mark-validated')
  async markVatIdValidated(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<AdminSupplierProfileDetailDto> {
    return await this.supplierProfilesAdminService.markVatIdValidated(id);
  }

  @Post(':id/data')
  async addCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: AddSupplierProfileCustomDataDto,
  ): Promise<AdminSupplierProfileDetailDto> {
    return await this.supplierProfilesAdminService.addCustomData(id, dto.key, dto.value);
  }

  @Post(':id/data/:key')
  async updateCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('key') key: string,
    @Body() dto: UpdateSupplierProfileCustomDataDto,
  ): Promise<AdminSupplierProfileDetailDto> {
    return await this.supplierProfilesAdminService.updateCustomData(id, key, dto.value);
  }

  @Delete(':id/data/:key')
  async deleteCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('key') key: string,
  ): Promise<AdminSupplierProfileDetailDto> {
    return await this.supplierProfilesAdminService.deleteCustomData(id, key);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
    await this.supplierProfilesAdminService.delete(id);
  }
}
