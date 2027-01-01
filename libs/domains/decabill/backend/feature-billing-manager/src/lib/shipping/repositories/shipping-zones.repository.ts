import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';

import { ShippingRateEntity } from '../entities/shipping-rate.entity';
import { ShippingZoneEntity } from '../entities/shipping-zone.entity';

/** Shipping zones and their rates of the request tenant. */
@Injectable()
export class ShippingZonesRepository {
  constructor(
    @InjectRepository(ShippingZoneEntity)
    private readonly zones: Repository<ShippingZoneEntity>,
    @InjectRepository(ShippingRateEntity)
    private readonly rates: Repository<ShippingRateEntity>,
  ) {}

  async findAll(options: { activeOnly?: boolean } = {}): Promise<ShippingZoneEntity[]> {
    return await this.zones.find({
      where: { tenantId: getRequiredTenantId(), ...(options.activeOnly ? { isActive: true } : {}) },
      order: { position: 'ASC', name: 'ASC' },
    });
  }

  async findByIdOrThrow(id: string, manager?: EntityManager): Promise<ShippingZoneEntity> {
    const repository = manager ? manager.getRepository(ShippingZoneEntity) : this.zones;
    const zone = await repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });

    if (!zone) {
      throw new NotFoundException('Shipping zone not found');
    }

    return zone;
  }

  async ratesOf(zoneIds: string[], manager?: EntityManager): Promise<ShippingRateEntity[]> {
    if (zoneIds.length === 0) {
      return [];
    }

    const repository = manager ? manager.getRepository(ShippingRateEntity) : this.rates;

    return await repository.find({ where: { zoneId: In(zoneIds), tenantId: getRequiredTenantId() } });
  }

  async countZones(): Promise<number> {
    return await this.zones.count({ where: { tenantId: getRequiredTenantId() } });
  }
}
