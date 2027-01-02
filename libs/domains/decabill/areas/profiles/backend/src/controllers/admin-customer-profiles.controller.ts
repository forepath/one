import type {
  AdminCustomerProfileDetail,
  AdminCustomerProfileListItem,
  CustomerProfileOverview,
  CustomerProfileResponse,
  ProfilePage,
  ProfileTrustScore,
} from '@decabill/profiles-api';
import {
  canSeeAccountSecurity,
  getUserFromRequest,
  type RequestWithUser,
} from '@forepath/decabill/backend/util-billing-access';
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
  Put,
  Query,
  Req,
} from '@nestjs/common';

import { CUSTOMER_PROFILE_VERSION, CUSTOMER_DATA_VERSION } from '../constants/profile-versions.constants';
import { CreateAdminCustomerProfileDto } from '../dto/admin-customer-profile.dto';
import { AddCustomDataDto, UpdateCustomDataDto } from '../dto/custom-data.dto';
import { UpdateCustomerBillingCurrencyDto } from '../dto/customer-billing-currency.dto';
import { CustomerProfileDto } from '../dto/customer-profile.dto';
import { CustomerProfilesAdminService } from '../services/customer-profiles-admin.service';
import { ProfileOverviewService } from '../services/profile-overview.service';

@Controller('admin/billing/customer-profiles')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('customer_profile:admin')
export class AdminCustomerProfilesController {
  constructor(
    private readonly customerProfilesAdminService: CustomerProfilesAdminService,
    private readonly profileOverviewService: ProfileOverviewService,
  ) {}

  @Get()
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
  ): Promise<ProfilePage<AdminCustomerProfileListItem<Date>>> {
    return await this.customerProfilesAdminService.list(limit ?? 10, offset ?? 0, search);
  }

  @Get(':id')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<AdminCustomerProfileDetail<Date>> {
    return await this.customerProfilesAdminService.getById(id);
  }

  /** Context of the profile for the admin detail page (trust snapshot, account security state, related counts). */
  @Get(':id/overview')
  async overview(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<CustomerProfileOverview<Date>> {
    return await this.profileOverviewService.getCustomerOverview(
      id,
      canSeeAccountSecurity(getUserFromRequest(req ?? ({} as RequestWithUser))),
    );
  }

  @Get(':id/trust-score')
  async getTrustScore(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<ProfileTrustScore<Date>> {
    return await this.customerProfilesAdminService.getTrustScore(id);
  }

  @Post()
  async create(@Body() dto: CreateAdminCustomerProfileDto): Promise<CustomerProfileResponse<Date>> {
    return await this.customerProfilesAdminService.create(dto);
  }

  @Post(':id')
  @Protected(CUSTOMER_PROFILE_VERSION, {
    current: (customers: AdminCustomerProfilesController, { params }) => customers.get(String(params['id'])),
  })
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: CustomerProfileDto,
  ): Promise<CustomerProfileResponse<Date>> {
    return await this.customerProfilesAdminService.update(id, dto);
  }

  /** Changes the customer's billing currency (`null` = tenant default); 409 with `blockers` while anything is open. */
  @Put(':id/currency')
  @Protected(CUSTOMER_PROFILE_VERSION, {
    current: (customers: AdminCustomerProfilesController, { params }) => customers.get(String(params['id'])),
  })
  async updateCurrency(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateCustomerBillingCurrencyDto,
  ): Promise<AdminCustomerProfileDetail<Date>> {
    return await this.customerProfilesAdminService.changeCurrency(id, dto.currency || null);
  }

  @Post(':id/trust-score/recompute')
  @Unprotected('Only calculates the trust score')
  async recomputeTrustScore(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<ProfileTrustScore<Date>> {
    return await this.customerProfilesAdminService.recomputeTrustScore(id);
  }

  @Post(':id/vat-id/revalidate')
  @Unprotected('Only asks for the state of the VAT ID again')
  async revalidateVatId(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<CustomerProfileResponse<Date>> {
    return await this.customerProfilesAdminService.revalidateVatId(id);
  }

  @Post(':id/vat-id/mark-validated')
  @Protected(CUSTOMER_PROFILE_VERSION, {
    current: (customers: AdminCustomerProfilesController, { params }) => customers.get(String(params['id'])),
  })
  async markVatIdValidated(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<CustomerProfileResponse<Date>> {
    return await this.customerProfilesAdminService.markVatIdValidated(id);
  }

  @Post(':id/data')
  @Protected(CUSTOMER_DATA_VERSION, {
    current: (customers: AdminCustomerProfilesController, { params }) => customers.get(String(params['id'])),
  })
  async addCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: AddCustomDataDto,
  ): Promise<AdminCustomerProfileDetail<Date>> {
    return await this.customerProfilesAdminService.addCustomData(id, dto.key, dto.value);
  }

  @Post(':id/data/:key')
  @Protected(CUSTOMER_DATA_VERSION, {
    current: (customers: AdminCustomerProfilesController, { params }) => customers.get(String(params['id'])),
  })
  async updateCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('key') key: string,
    @Body() dto: UpdateCustomDataDto,
  ): Promise<AdminCustomerProfileDetail<Date>> {
    return await this.customerProfilesAdminService.updateCustomData(id, key, dto.value);
  }

  @Delete(':id/data/:key')
  @Protected(CUSTOMER_DATA_VERSION, {
    current: (customers: AdminCustomerProfilesController, { params }) => customers.get(String(params['id'])),
  })
  async deleteCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('key') key: string,
  ): Promise<AdminCustomerProfileDetail<Date>> {
    return await this.customerProfilesAdminService.deleteCustomData(id, key);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Protected(CUSTOMER_PROFILE_VERSION, {
    current: (customers: AdminCustomerProfilesController, { params }) => customers.get(String(params['id'])),
  })
  async delete(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
    await this.customerProfilesAdminService.delete(id);
  }
}
