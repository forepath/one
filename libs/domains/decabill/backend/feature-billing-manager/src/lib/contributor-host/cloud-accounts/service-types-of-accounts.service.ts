import {
  CustomerCloudAccountMode,
  resolveServiceTypeAllowedProviders,
} from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';

import type {
  AccountServiceType,
  AccountServiceTypesApi,
} from '../../cloud-accounts/types/account-service-types.types';
import { ServiceTypeEntity } from '../../entities/service-type.entity';

/** Tells the area cloud-accounts which service types allow own accounts. Goes with the area catalog. */
@Injectable()
export class ServiceTypesOfAccountsService implements AccountServiceTypesApi {
  constructor(private readonly dataSource: DataSource) {}

  async listConnectable(): Promise<AccountServiceType[]> {
    const rows = await this.dataSource
      .getRepository(ServiceTypeEntity)
      .createQueryBuilder('st')
      .where('st.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('st.is_active = true')
      .andWhere(
        `EXISTS (SELECT 1 FROM billing_service_plans plan WHERE plan.service_type_id = st.id AND plan.tenant_id = :tenantId
           AND plan.is_active = true AND plan.customer_cloud_account_mode <> :prohibited)`,
        { prohibited: CustomerCloudAccountMode.PROHIBITED },
      )
      .orderBy('st.name', 'ASC')
      .getMany();

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description ?? null,
      providerIds: resolveServiceTypeAllowedProviders(row),
    }));
  }

  async listNames(serviceTypeIds: readonly string[]): Promise<Map<string, string>> {
    if (serviceTypeIds.length === 0) return new Map();

    const rows = await this.dataSource
      .getRepository(ServiceTypeEntity)
      .find({ where: { id: In([...serviceTypeIds]) }, select: { id: true, name: true } });

    return new Map(rows.map((row) => [row.id, row.name]));
  }
}
