import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';

import { NodeActionEntity, type NodeActionMode, type NodeActionStatus } from '../entities/node-action.entity';

export interface CreateNodeActionData {
  nodeAgentId: string;
  subscriptionItemId: string;
  kind: string;
  mode: NodeActionMode;
  purpose: string;
  payload: string;
  timeoutMs: number;
  expiresAt: Date;
}

const OPEN_STATUSES: NodeActionStatus[] = ['queued', 'dispatched', 'running'];

@Injectable()
export class NodeActionsRepository {
  constructor(
    @InjectRepository(NodeActionEntity)
    private readonly repository: Repository<NodeActionEntity>,
  ) {}

  async create(data: CreateNodeActionData): Promise<NodeActionEntity> {
    return await this.repository.save(
      this.repository.create({ ...data, tenantId: getRequiredTenantId(), status: 'queued' }),
    );
  }

  /** Drops the payload (script) of an action, whatever its state (sensitive commands). */
  async clearPayload(id: string): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, { payload: null });
  }

  async findById(id: string): Promise<NodeActionEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  /** Not yet finished actions of an agent, oldest first (sent again after a reconnect). */
  async findOpenForAgent(nodeAgentId: string): Promise<NodeActionEntity[]> {
    return await this.repository.find({
      where: { nodeAgentId, tenantId: getRequiredTenantId(), status: In(OPEN_STATUSES) },
      order: { createdAt: 'ASC' },
      take: 100,
    });
  }

  /**
   * Page of an item's action history, newest first. `search` matches purpose (with or without dashes), status, kind
   * and exit code; script output is encrypted at rest and therefore not searchable.
   */
  async pageForItem(
    subscriptionItemId: string,
    params: { skip: number; take: number; search?: string },
  ): Promise<[NodeActionEntity[], number]> {
    const qb = this.repository
      .createQueryBuilder('action')
      .select([
        'action.id',
        'action.subscriptionItemId',
        'action.kind',
        'action.mode',
        'action.purpose',
        'action.status',
        'action.timeoutMs',
        'action.createdAt',
        'action.dispatchedAt',
        'action.startedAt',
        'action.finishedAt',
        'action.exitCode',
        'action.error',
        'action.output',
      ])
      .where('action.subscription_item_id = :subscriptionItemId', { subscriptionItemId })
      .andWhere('action.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });
    const terms = (params.search ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);

    terms.forEach((term, index) => {
      const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

      qb.andWhere(
        `(action.purpose ILIKE :t${index} OR replace(action.purpose, '-', ' ') ILIKE :t${index} OR ` +
          `action.status ILIKE :t${index} OR replace(action.status, '_', ' ') ILIKE :t${index} OR ` +
          `action.kind ILIKE :t${index} OR action.exit_code::text = :e${index})`,
        { [`t${index}`]: like, [`e${index}`]: term },
      );
    });

    return await qb.orderBy('action.created_at', 'DESC').skip(params.skip).take(params.take).getManyAndCount();
  }

  /** Status transition guarded by the expected current status (no lost updates between processes). */
  async transition(
    id: string,
    from: NodeActionStatus[],
    patch: Partial<NodeActionEntity> & { status: NodeActionStatus },
  ): Promise<boolean> {
    const result = await this.repository.update({ id, tenantId: getRequiredTenantId(), status: In(from) }, patch);

    return (result.affected ?? 0) === 1;
  }

  /** Transition requested by an agent: only for actions of that agent. */
  async transitionForAgent(
    id: string,
    nodeAgentId: string,
    from: NodeActionStatus[],
    patch: Partial<NodeActionEntity> & { status: NodeActionStatus },
  ): Promise<boolean> {
    const result = await this.repository.update(
      { id, nodeAgentId, tenantId: getRequiredTenantId(), status: In(from) },
      patch,
    );

    return (result.affected ?? 0) === 1;
  }

  async cancelOpenForAgent(nodeAgentId: string, now: Date, reason: string): Promise<number> {
    const result = await this.repository.update(
      { nodeAgentId, tenantId: getRequiredTenantId(), status: In(OPEN_STATUSES) },
      { status: 'canceled', finishedAt: now, error: reason, payload: null },
    );

    return result.affected ?? 0;
  }

  /** Every tenant: queued actions past their queue expiry. */
  async findExpiredQueued(now: Date, limit = 500): Promise<NodeActionEntity[]> {
    return await this.repository.find({
      where: { status: 'queued', expiresAt: LessThan(now) },
      take: limit,
      select: { id: true, tenantId: true, nodeAgentId: true, subscriptionItemId: true, purpose: true, mode: true },
    });
  }

  /** Every tenant: dispatched / running actions older than their timeout (plus a grace period). */
  async findOverdue(now: Date, graceMs: number, limit = 500): Promise<NodeActionEntity[]> {
    return await this.repository
      .createQueryBuilder('action')
      .select([
        'action.id',
        'action.tenantId',
        'action.nodeAgentId',
        'action.subscriptionItemId',
        'action.purpose',
        'action.mode',
      ])
      .where('action.status IN (:...statuses)', { statuses: ['dispatched', 'running'] })
      .andWhere(
        "COALESCE(action.started_at, action.dispatched_at) + (action.timeout_ms + :grace) * interval '1 millisecond' < :now",
        { grace: graceMs, now },
      )
      .take(limit)
      .getMany();
  }

  async finalizeUnscoped(
    id: string,
    from: NodeActionStatus[],
    patch: Partial<NodeActionEntity> & { status: NodeActionStatus },
  ): Promise<boolean> {
    const result = await this.repository.update({ id, status: In(from) }, patch);

    return (result.affected ?? 0) === 1;
  }

  /** Every tenant: deletes finished interactive actions after `interactiveCutoff` and payload-free history past retention. */
  async purge(interactiveCutoff: Date, historyCutoff: Date): Promise<number> {
    const interactive = await this.repository
      .createQueryBuilder()
      .delete()
      .where('mode = :mode', { mode: 'interactive' })
      .andWhere('status NOT IN (:...open)', { open: OPEN_STATUSES })
      .andWhere('created_at < :cutoff', { cutoff: interactiveCutoff })
      .execute();
    const history = await this.repository
      .createQueryBuilder()
      .delete()
      .where('status NOT IN (:...open)', { open: OPEN_STATUSES })
      .andWhere('created_at < :cutoff', { cutoff: historyCutoff })
      .execute();

    return (interactive.affected ?? 0) + (history.affected ?? 0);
  }
}
