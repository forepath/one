import { normalizeCustomerReference } from '@decabill/profiles-api';
import { normalizeVatId, VatIdValidationStatus } from '@decabill/tax-currency-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';

import type { SupplierProfileFieldsDto } from '../dto/admin-supplier-profile.dto';
import type { SupplierProfileEntity } from '../entities/supplier-profile.entity';
import { SupplierNumberSequencesRepository } from '../repositories/supplier-number-sequences.repository';
import { SupplierProfilesRepository } from '../repositories/supplier-profiles.repository';
import { inferCustomerType } from '../utils/profile-fields.utils';

import { ProfileVatIdsService } from './profile-vat-ids.service';

@Injectable()
export class SupplierProfilesService {
  constructor(
    private readonly profiles: SupplierProfilesRepository,
    private readonly numbers: SupplierNumberSequencesRepository,
    private readonly vatIds: ProfileVatIdsService,
  ) {}

  async create(dto: SupplierProfileFieldsDto): Promise<SupplierProfileEntity> {
    const patch = this.toPatch(dto, null);
    const { number, numberScope } = await this.numbers.nextSupplierNumber();
    const created = await this.profiles.create({
      ...patch,
      tenantId: getRequiredTenantId(),
      supplierNumber: number,
      numberScope,
      customData: {},
      vatIdValidationStatus: patch.vatIdValidationStatus ?? VatIdValidationStatus.NONE,
    });

    return await this.checkVatId(created, null, patch);
  }

  async update(id: string, dto: SupplierProfileFieldsDto): Promise<SupplierProfileEntity> {
    const existing = await this.profiles.getById(id);
    const patch = this.toPatch(dto, existing);

    return await this.checkVatId(await this.profiles.update(id, patch), existing, patch);
  }

  async revalidateVatId(id: string): Promise<SupplierProfileEntity> {
    const profile = await this.profiles.getById(id);

    return await this.profiles.update(profile.id, await this.vatIds.check(profile, profile.id));
  }

  async confirmVatId(id: string): Promise<SupplierProfileEntity> {
    const profile = await this.profiles.getById(id);

    return await this.profiles.update(profile.id, this.vatIds.confirm(profile.vatId));
  }

  private async checkVatId(
    profile: SupplierProfileEntity,
    previous: SupplierProfileEntity | null,
    patch: Partial<SupplierProfileEntity>,
  ): Promise<SupplierProfileEntity> {
    const vatId = await this.vatIds.checkAfterChange(profile, profile.id, previous, patch);

    return vatId ? await this.profiles.update(profile.id, vatId) : profile;
  }

  private toPatch(
    dto: SupplierProfileFieldsDto,
    existing: SupplierProfileEntity | null,
  ): Partial<SupplierProfileEntity> {
    const patch: Partial<SupplierProfileEntity> = { ...dto };
    const customerType = inferCustomerType({ ...existing, ...dto });

    if (customerType) patch.customerType = customerType;

    if ('vatId' in dto) patch.vatId = normalizeVatId(dto.vatId);

    if ('ourCustomerNumber' in dto) patch.ourCustomerNumber = normalizeCustomerReference(dto.ourCustomerNumber);

    return patch;
  }
}
