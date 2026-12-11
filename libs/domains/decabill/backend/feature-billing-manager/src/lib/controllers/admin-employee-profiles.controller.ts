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
  AddEmployeeProfileCustomDataDto,
  CreateAdminEmployeeProfileDto,
  RevalueEmployeeCostsDto,
  type RevalueEmployeeCostsResponseDto,
  UpdateEmployeeProfileCustomDataDto,
  UpdateEmployeeProfileDto,
  type AdminEmployeeProfileDetailDto,
  type PaginatedAdminEmployeeProfilesResponseDto,
} from '../dto/employee-profile.dto';
import { EmployeeProfilesAdminService } from '../services/employee-profiles-admin.service';

/** Largest page of the employee list. */
const MAX_PAGE_SIZE = 200;

/**
 * Administration → Employees: profiles (number, name, address, contact) of admin and manager accounts.
 * Admin-only (managers are excluded on purpose, like tenant settings).
 */
@Controller('admin/billing/employee-profiles')
@UsersRoles(UserRole.ADMIN)
@RequireScopes('employee_profile:admin')
export class AdminEmployeeProfilesController {
  constructor(private readonly employeeProfilesAdminService: EmployeeProfilesAdminService) {}

  @Get()
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
  ): Promise<PaginatedAdminEmployeeProfilesResponseDto> {
    const pageSize = Math.min(Math.max(limit ?? 10, 1), MAX_PAGE_SIZE);

    return await this.employeeProfilesAdminService.list(pageSize, Math.max(offset ?? 0, 0), search);
  }

  @Get(':id')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<AdminEmployeeProfileDetailDto> {
    return await this.employeeProfilesAdminService.getById(id);
  }

  @Post()
  async create(@Body() dto: CreateAdminEmployeeProfileDto): Promise<AdminEmployeeProfileDetailDto> {
    return await this.employeeProfilesAdminService.create(dto);
  }

  @Post(':id')
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateEmployeeProfileDto,
  ): Promise<AdminEmployeeProfileDetailDto> {
    return await this.employeeProfilesAdminService.update(id, dto);
  }

  /**
   * Values the employee's project hours and trips of a period again at the current internal rate (after a rate
   * correction; valued hours otherwise keep the rate of their day).
   */
  @Post(':id/revalue')
  async revalue(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: RevalueEmployeeCostsDto,
  ): Promise<RevalueEmployeeCostsResponseDto> {
    return await this.employeeProfilesAdminService.revalue(id, dto);
  }

  @Post(':id/data')
  async addCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: AddEmployeeProfileCustomDataDto,
  ): Promise<AdminEmployeeProfileDetailDto> {
    return await this.employeeProfilesAdminService.addCustomData(id, dto.key, dto.value);
  }

  @Post(':id/data/:key')
  async updateCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('key') key: string,
    @Body() dto: UpdateEmployeeProfileCustomDataDto,
  ): Promise<AdminEmployeeProfileDetailDto> {
    return await this.employeeProfilesAdminService.updateCustomData(id, key, dto.value);
  }

  @Delete(':id/data/:key')
  async deleteCustomData(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('key') key: string,
  ): Promise<AdminEmployeeProfileDetailDto> {
    return await this.employeeProfilesAdminService.deleteCustomData(id, key);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
    await this.employeeProfilesAdminService.delete(id);
  }
}
