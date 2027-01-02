import type {
  AdminSupplierProfileDetail,
  AdminSupplierProfileListItem,
  ProfilePage,
  ProfileTrustScore,
  SupplierProfileOverview,
} from '@decabill/profiles-api';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Protected, Unprotected } from '@forepath/shared/backend/util-versions';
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

import { SUPPLIER_PROFILE_VERSION, SUPPLIER_DATA_VERSION } from '../constants/profile-versions.constants';
import { CreateAdminSupplierProfileDto, SupplierProfileFieldsDto } from '../dto/admin-supplier-profile.dto';
import { AddCustomDataDto, UpdateCustomDataDto } from '../dto/custom-data.dto';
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
  ): Promise<ProfilePage<AdminSupplierProfileListItem<Date>>> {
    return await this.supplierProfilesAdminService.list(limit ?? 10, offset ?? 0, search);
  }

  @Get(':id')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<AdminSupplierProfileDetail<Date>> {
    return await this.supplierProfilesAdminService.getById(id);
  }

  /** Context of the supplier for the admin detail page (trust snapshot, related counts). */
  @Get(':id/overview')
  async overview(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<SupplierProfileOverview<Date>> {
    return await this.profileOverviewService.getSupplierOverview(id);
  }

  @Get(':id/trust-score')
  async getTrustScore(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<ProfileTrustScore<Date>> {
    return await this.profileOverviewService.getSupplierTrustScore(id);
  }

  @Post(':id/trust-score/recompute')
  @Unprotected('Only calculates the trust score')
  async recomputeTrustScore(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<ProfileTrustScore<Date>> {
    return await this.profileOverviewService.recomputeSupplierTrustScore(id);
  }

  @Post()
  async create(@Body() dto: CreateAdminSupplierProfileDto): Promise<AdminSupplierProfileDetail<Date>> {
    return await this.supplierProfilesAdminService.create(dto);
  }

  @Post(':id')
  @Protected(SUPPLIER_PROFILE_VERSION, {
    current: (suppliers: AdminSupplierProfilesController, { params }) => suppliers.get(String(params['id'])),
  })
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: SupplierProfileFieldsDto,
  ): Promise<AdminSupplierProfileDetail<Date>> {
    return await this.supplierProfilesAdminService.update(id, dto);
  }

  @Post(':id/vat-id/revalidate')
  @Unprotected('Only asks for the state of the VAT ID again')
  async revalidateVatId(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<AdminSupplierProfileDetail<Date>> {
    return await this.supplierProfilesAdminService.revalidateVatId(id);
  }

  @Post(':id/vat-id/mark-validated')
  @Protected(SUPPLIER_PROFILE_VERSION, {
    current: (suppliers: AdminSupplierProfilesController, { params }) => suppliers.get(String(params['id'])),
  })
  async markVatIdValidated(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<AdminSupplierProfileDetail<Date>> {
    return await this.supplierProfilesAdminService.markVatIdValidated(id);
  }

  @Post(':id/data')
  @Protected(SUPPLIER_DATA_VERSION, {
    current: (suppliers: AdminSupplierProfilesController, { params }) => suppliers.get(String(params['id'])),
  })
  async addCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: AddCustomDataDto,
  ): Promise<AdminSupplierProfileDetail<Date>> {
    return await this.supplierProfilesAdminService.addCustomData(id, dto.key, dto.value);
  }

  @Post(':id/data/:key')
  @Protected(SUPPLIER_DATA_VERSION, {
    current: (suppliers: AdminSupplierProfilesController, { params }) => suppliers.get(String(params['id'])),
  })
  async updateCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('key') key: string,
    @Body() dto: UpdateCustomDataDto,
  ): Promise<AdminSupplierProfileDetail<Date>> {
    return await this.supplierProfilesAdminService.updateCustomData(id, key, dto.value);
  }

  @Delete(':id/data/:key')
  @Protected(SUPPLIER_DATA_VERSION, {
    current: (suppliers: AdminSupplierProfilesController, { params }) => suppliers.get(String(params['id'])),
  })
  async deleteCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('key') key: string,
  ): Promise<AdminSupplierProfileDetail<Date>> {
    return await this.supplierProfilesAdminService.deleteCustomData(id, key);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Protected(SUPPLIER_PROFILE_VERSION, {
    current: (suppliers: AdminSupplierProfilesController, { params }) => suppliers.get(String(params['id'])),
  })
  async delete(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
    await this.supplierProfilesAdminService.delete(id);
  }
}
