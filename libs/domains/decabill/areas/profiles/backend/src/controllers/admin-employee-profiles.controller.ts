import type {
  AdminEmployeeProfileDetail,
  AdminEmployeeProfileListItem,
  EmployeeProfileOverview,
  EmployeeTimeEntryPage,
  ProfilePage,
  ProfileTrustScore,
  RevaluedEmployeeCosts,
} from '@decabill/profiles-api';
import {
  canSeeAccountSecurity,
  getUserFromRequest,
  type RequestWithUser,
} from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Protected, Unprotected } from '@forepath/shared/backend/util-versions';
import {
  BadRequestException,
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
  Req,
} from '@nestjs/common';

import { EMPLOYEE_PROFILE_VERSION, EMPLOYEE_DATA_VERSION } from '../constants/profile-versions.constants';
import { AddCustomDataDto, UpdateCustomDataDto } from '../dto/custom-data.dto';
import {
  CreateAdminEmployeeProfileDto,
  RevalueEmployeeCostsDto,
  UpdateEmployeeProfileDto,
} from '../dto/employee-profile.dto';
import { EmployeeProfilesAdminService } from '../services/employee-profiles-admin.service';
import { ProfileOverviewService } from '../services/profile-overview.service';

/** Largest page of the employee list. */
const MAX_PAGE_SIZE = 200;

function parseOptionalDate(value: string | undefined, name: string): Date | undefined {
  if (!value) {
    return undefined;
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`Invalid ${name} date`);
  }

  return parsed;
}

/**
 * Administration → Employees: profiles (number, name, address, contact) of admin and manager accounts.
 * Admin-only (managers are excluded on purpose, like tenant settings).
 */
@Controller('admin/billing/employee-profiles')
@UsersRoles(UserRole.ADMIN)
@RequireScopes('employee_profile:admin')
export class AdminEmployeeProfilesController {
  constructor(
    private readonly employeeProfilesAdminService: EmployeeProfilesAdminService,
    private readonly profileOverviewService: ProfileOverviewService,
  ) {}

  @Get()
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
  ): Promise<ProfilePage<AdminEmployeeProfileListItem<Date>>> {
    const pageSize = Math.min(Math.max(limit ?? 10, 1), MAX_PAGE_SIZE);

    return await this.employeeProfilesAdminService.list(pageSize, Math.max(offset ?? 0, 0), search);
  }

  @Get(':id')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<AdminEmployeeProfileDetail<Date>> {
    return await this.employeeProfilesAdminService.getById(id);
  }

  /** Context of the employee for the admin detail page (trust snapshot, account security state, activity). */
  @Get(':id/overview')
  async overview(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<EmployeeProfileOverview<Date>> {
    return await this.profileOverviewService.getEmployeeOverview(
      id,
      canSeeAccountSecurity(getUserFromRequest(req ?? ({} as RequestWithUser))),
    );
  }

  /** Time entries of the employee across all projects (newest first; optional `from` / `to` ISO dates). */
  @Get(':id/time-entries')
  async timeEntries(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<EmployeeTimeEntryPage<Date>> {
    return await this.profileOverviewService.listEmployeeTimeEntries(id, {
      limit: Math.min(Math.max(limit ?? 25, 1), MAX_PAGE_SIZE),
      offset: Math.max(offset ?? 0, 0),
      from: parseOptionalDate(from, 'from'),
      to: parseOptionalDate(to, 'to'),
    });
  }

  @Get(':id/trust-score')
  async getTrustScore(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<ProfileTrustScore<Date>> {
    return await this.profileOverviewService.getEmployeeTrustScore(id);
  }

  @Post(':id/trust-score/recompute')
  @Unprotected('Only calculates the trust score')
  async recomputeTrustScore(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<ProfileTrustScore<Date>> {
    return await this.profileOverviewService.recomputeEmployeeTrustScore(id);
  }

  @Post()
  async create(@Body() dto: CreateAdminEmployeeProfileDto): Promise<AdminEmployeeProfileDetail<Date>> {
    return await this.employeeProfilesAdminService.create(dto);
  }

  @Post(':id')
  @Protected(EMPLOYEE_PROFILE_VERSION, {
    current: (employees: AdminEmployeeProfilesController, { params }) => employees.get(String(params['id'])),
  })
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateEmployeeProfileDto,
  ): Promise<AdminEmployeeProfileDetail<Date>> {
    return await this.employeeProfilesAdminService.update(id, dto);
  }

  /**
   * Values the employee's project hours and trips of a period again at the current internal rate (after a rate
   * correction; valued hours otherwise keep the rate of their day).
   */
  @Post(':id/revalue')
  @Unprotected('Only values hours at the rate that is stored')
  async revalue(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: RevalueEmployeeCostsDto,
  ): Promise<RevaluedEmployeeCosts> {
    return await this.employeeProfilesAdminService.revalue(id, dto);
  }

  @Post(':id/data')
  @Protected(EMPLOYEE_DATA_VERSION, {
    current: (employees: AdminEmployeeProfilesController, { params }) => employees.get(String(params['id'])),
  })
  async addCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: AddCustomDataDto,
  ): Promise<AdminEmployeeProfileDetail<Date>> {
    return await this.employeeProfilesAdminService.addCustomData(id, dto.key, dto.value);
  }

  @Post(':id/data/:key')
  @Protected(EMPLOYEE_DATA_VERSION, {
    current: (employees: AdminEmployeeProfilesController, { params }) => employees.get(String(params['id'])),
  })
  async updateCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('key') key: string,
    @Body() dto: UpdateCustomDataDto,
  ): Promise<AdminEmployeeProfileDetail<Date>> {
    return await this.employeeProfilesAdminService.updateCustomData(id, key, dto.value);
  }

  @Delete(':id/data/:key')
  @Protected(EMPLOYEE_DATA_VERSION, {
    current: (employees: AdminEmployeeProfilesController, { params }) => employees.get(String(params['id'])),
  })
  async deleteCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('key') key: string,
  ): Promise<AdminEmployeeProfileDetail<Date>> {
    return await this.employeeProfilesAdminService.deleteCustomData(id, key);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Protected(EMPLOYEE_PROFILE_VERSION, {
    current: (employees: AdminEmployeeProfilesController, { params }) => employees.get(String(params['id'])),
  })
  async delete(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
    await this.employeeProfilesAdminService.delete(id);
  }
}
