import { randomBytes, randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import type { BackupPlanEntity } from '../../entities/backup-plan.entity';
import type { BackupRunEntity } from '../../entities/backup-run.entity';
import type { BackupSetEntity } from '../../entities/backup-set.entity';
import type { BackupTargetEntity } from '../../entities/backup-target.entity';
import { BackupPlansRepository } from '../../repositories/backup-plans.repository';
import { BackupSetsRepository } from '../../repositories/backup-sets.repository';
import { BackupTargetsRepository } from '../../repositories/backup-targets.repository';
import type { BackupServiceContext } from '../../types/backup-access.types';
import { isNewFullSetDue } from '../../utils/backup-schedule.utils';
import { backupServiceFolder } from '../../utils/backup-target.utils';
import { BackupAccessService } from '../backup-access.service';

/** Where backups go: the target and the set of a backup, and a server that can reach them. */
@Injectable()
export class BackupStorageService {
  constructor(
    private readonly plans: BackupPlansRepository,
    private readonly targets: BackupTargetsRepository,
    private readonly sets: BackupSetsRepository,
    private readonly access: BackupAccessService,
  ) {}

  async findTargetOf(plan: Pick<BackupPlanEntity, 'targetId' | 'userId'>): Promise<BackupTargetEntity | null> {
    const target = plan.targetId
      ? await this.targets.findById(plan.targetId)
      : await this.targets.findDefault(plan.userId);

    return target?.userId === plan.userId ? target : null;
  }

  /** The set a backup goes to: safety backups bring theirs, full backups and due fulls start a new one. */
  async findSetFor(run: BackupRunEntity): Promise<{ set: BackupSetEntity; target: BackupTargetEntity } | null> {
    if (run.setId) {
      const set = await this.sets.findById(run.setId);
      const target = set ? await this.targets.findById(set.targetId) : null;

      return set && target && target.userId === run.userId ? { set, target } : null;
    }

    const plan = run.planId ? await this.plans.findById(run.planId) : null;
    const target = plan ? await this.findTargetOf(plan) : null;

    if (!plan || !target) return null;

    const current = run.mode === 'full' ? null : await this.sets.findCurrent(plan.id, target.id);

    if (current && !isNewFullSetDue(plan.fullInterval, current.createdAt, new Date())) return { set: current, target };

    return { set: await this.createSet(run, target, plan.id), target };
  }

  async createSet(
    owner: Pick<BackupRunEntity, 'userId' | 'subscriptionItemId'>,
    target: BackupTargetEntity,
    planId: string | null,
  ): Promise<BackupSetEntity> {
    const [existing] = await this.sets.listByItem(owner.subscriptionItemId);
    const id = randomUUID();

    return await this.sets.create({
      id,
      userId: owner.userId,
      targetId: target.id,
      subscriptionItemId: owner.subscriptionItemId,
      planId,
      path: `${backupServiceFolder(owner.subscriptionItemId)}/${id}`,
      // One password per service: a single recovery kit opens all of its sets.
      password: existing?.password ?? randomBytes(32).toString('base64url'),
      // Safety backups are single: their set takes nothing else.
      retired: planId === null,
    });
  }

  /** The backed-up service, otherwise any other service of the same customer with the add-on. */
  async findServerFor(
    set: Pick<BackupSetEntity, 'subscriptionItemId' | 'userId'>,
  ): Promise<BackupServiceContext | null> {
    const own = await this.access.assertOwnItem(set.subscriptionItemId, set.userId).catch(() => null);

    if (own) return own;

    for (const item of await this.access.listServicesOf(set.userId)) {
      const other = await this.access.assertOwnItem(item.id, set.userId).catch(() => null);

      if (other) return other;
    }

    return null;
  }
}
