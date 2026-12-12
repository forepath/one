import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { IntegratedStackSettingsEntity } from '../entities/integrated-stack-settings.entity';
import type { ChildAddonLists } from '../utils/addon-children.utils';
import { getRequiredTenantId } from '../utils/tenant-query.utils';

@Injectable()
export class IntegratedStackSettingsRepository {
  constructor(
    @InjectRepository(IntegratedStackSettingsEntity)
    private readonly repository: Repository<IntegratedStackSettingsEntity>,
  ) {}

  async findAll(): Promise<IntegratedStackSettingsEntity[]> {
    return await this.repository.find({ where: { tenantId: getRequiredTenantId() }, order: { stackKey: 'ASC' } });
  }

  async findByStackKey(stackKey: string): Promise<IntegratedStackSettingsEntity | null> {
    return await this.repository.findOne({ where: { stackKey, tenantId: getRequiredTenantId() } });
  }

  /** Stack settings of the tenant that list `addonId` as a child addon. */
  async findParentsOfChildAddon(addonId: string): Promise<IntegratedStackSettingsEntity[]> {
    return await this.repository
      .createQueryBuilder('settings')
      .where('settings.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('settings.child_addon_ids @> CAST(:needle AS jsonb)', { needle: JSON.stringify([addonId]) })
      .getMany();
  }

  async upsertChildAddons(stackKey: string, lists: ChildAddonLists): Promise<IntegratedStackSettingsEntity> {
    const existing = await this.findByStackKey(stackKey);

    if (existing) {
      existing.childAddonIds = lists.childAddonIds;
      existing.mandatoryChildAddonIds = lists.mandatoryChildAddonIds;

      return await this.repository.save(existing);
    }

    return await this.repository.save(
      this.repository.create({
        tenantId: getRequiredTenantId(),
        stackKey,
        childAddonIds: lists.childAddonIds,
        mandatoryChildAddonIds: lists.mandatoryChildAddonIds,
      }),
    );
  }
}
