import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';

import { AlertPresetAssignmentEntity } from '../entities/alert-preset-assignment.entity';
import { AlertPresetEntity } from '../entities/alert-preset.entity';

/** Presets of the current tenant and the services that use them. */
@Injectable()
export class AlertPresetsRepository {
  constructor(
    @InjectRepository(AlertPresetEntity)
    private readonly presets: Repository<AlertPresetEntity>,
    @InjectRepository(AlertPresetAssignmentEntity)
    private readonly assignments: Repository<AlertPresetAssignmentEntity>,
  ) {}

  /** Own presets of the customer and the ones provided to everyone. */
  async listVisibleTo(userId: string): Promise<AlertPresetEntity[]> {
    const tenantId = getRequiredTenantId();

    return await this.presets.find({
      where: [
        { tenantId, userId },
        { tenantId, userId: IsNull() },
      ],
      order: { name: 'ASC' },
    });
  }

  async listAll(): Promise<AlertPresetEntity[]> {
    return await this.presets.find({ where: { tenantId: getRequiredTenantId() }, order: { name: 'ASC' } });
  }

  async listOwnedBy(userId: string): Promise<AlertPresetEntity[]> {
    return await this.presets.find({ where: { tenantId: getRequiredTenantId(), userId } });
  }

  async findById(id: string): Promise<AlertPresetEntity | null> {
    return await this.presets.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async listByIds(ids: readonly string[]): Promise<AlertPresetEntity[]> {
    return ids.length === 0
      ? []
      : await this.presets.find({ where: { id: In([...ids]), tenantId: getRequiredTenantId() } });
  }

  async create(data: Partial<AlertPresetEntity>): Promise<AlertPresetEntity> {
    return await this.presets.save(this.presets.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async save(preset: AlertPresetEntity): Promise<AlertPresetEntity> {
    return await this.presets.save(preset);
  }

  async delete(id: string): Promise<void> {
    await this.presets.delete({ id, tenantId: getRequiredTenantId() });
  }

  async listAssignments(filter: {
    presetId?: string;
    subscriptionItemId?: string;
    userId?: string;
  }): Promise<AlertPresetAssignmentEntity[]> {
    return await this.assignments.find({
      where: { ...filter, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findAssignment(presetId: string, subscriptionItemId: string): Promise<AlertPresetAssignmentEntity | null> {
    return await this.assignments.findOne({
      where: { presetId, subscriptionItemId, tenantId: getRequiredTenantId() },
    });
  }

  async createAssignment(data: Partial<AlertPresetAssignmentEntity>): Promise<AlertPresetAssignmentEntity> {
    return await this.assignments.save(this.assignments.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async updateAssignment(id: string, appliedVersion: number): Promise<void> {
    await this.assignments.update({ id, tenantId: getRequiredTenantId() }, { appliedVersion });
  }

  async deleteAssignment(id: string): Promise<void> {
    await this.assignments.delete({ id, tenantId: getRequiredTenantId() });
  }
}
