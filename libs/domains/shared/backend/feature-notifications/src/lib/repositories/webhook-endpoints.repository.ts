import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { WebhookEndpointEntity } from '../entities/webhook-endpoint.entity';

@Injectable()
export class WebhookEndpointsRepository {
  constructor(
    @InjectRepository(WebhookEndpointEntity)
    private readonly repository: Repository<WebhookEndpointEntity>,
  ) {}

  async create(data: Partial<WebhookEndpointEntity>): Promise<WebhookEndpointEntity> {
    const entity = this.repository.create(data);

    return await this.repository.save(entity);
  }

  async save(entity: WebhookEndpointEntity): Promise<WebhookEndpointEntity> {
    return await this.repository.save(entity);
  }

  async findByIdAndScope(id: string, scopeKey: string): Promise<WebhookEndpointEntity | null> {
    return await this.repository.findOne({ where: { id, scopeKey } });
  }

  /**
   * One page of the scope's endpoints, newest first. `search` matches name, URL and the subscribed event types
   * (case-insensitive, partial).
   */
  async findAllByScope(
    scopeKey: string,
    limit: number,
    offset: number,
    search?: string,
  ): Promise<WebhookEndpointEntity[]> {
    const qb = this.repository
      .createQueryBuilder('endpoint')
      .where('endpoint.scope_key = :scopeKey', { scopeKey })
      .orderBy('endpoint.createdAt', 'DESC')
      .take(limit)
      .skip(offset);
    const term = search?.trim();

    if (term) {
      qb.andWhere(
        '(endpoint.name ILIKE :term OR endpoint.url ILIKE :term OR CAST(endpoint.subscribed_events AS text) ILIKE :term)',
        { term: `%${term}%` },
      );
    }

    return await qb.getMany();
  }

  async findMatchingForDispatch(scopeKey: string, eventType: string): Promise<WebhookEndpointEntity[]> {
    return await this.repository
      .createQueryBuilder('endpoint')
      .where('endpoint.scope_key = :scopeKey', { scopeKey })
      .andWhere('endpoint.enabled = true')
      .andWhere('endpoint.subscribed_events @> :eventTypeJson', { eventTypeJson: JSON.stringify([eventType]) })
      .getMany();
  }

  async findAllBatch(offset: number, limit: number): Promise<WebhookEndpointEntity[]> {
    return await this.repository.find({
      order: { createdAt: 'ASC' },
      take: limit,
      skip: offset,
    });
  }

  async delete(entity: WebhookEndpointEntity): Promise<void> {
    await this.repository.remove(entity);
  }
}
