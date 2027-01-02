import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';

import { ClientIsolationSnapshotEntity } from '../entities/client-isolation-snapshot.entity';
import type { IsolationObservation } from '../types/isolation-observation.types';

/** What the computers of the workspaces offered when they were asked last. */
@Injectable()
export class ClientIsolationSnapshotsRepository {
  constructor(
    @InjectRepository(ClientIsolationSnapshotEntity)
    private readonly snapshots: Repository<ClientIsolationSnapshotEntity>,
  ) {}

  async findByClientId(clientId: string): Promise<ClientIsolationSnapshotEntity | null> {
    return await this.snapshots.findOne({ where: { clientId } });
  }

  async listCheckTimes(): Promise<Pick<ClientIsolationSnapshotEntity, 'clientId' | 'checkedAt'>[]> {
    return await this.snapshots.find({ select: { clientId: true, checkedAt: true } });
  }

  async recordCheck(clientId: string, checkedAt: Date): Promise<void> {
    await this.snapshots
      .createQueryBuilder()
      .insert()
      .into(ClientIsolationSnapshotEntity)
      .values({ clientId, checkedAt })
      .orUpdate(['checked_at'], ['client_id'])
      .execute();
  }

  /**
   * Stores the observation unless somebody else was faster. Only the one who gets true reports the change, so that
   * several requests and processes report it once.
   */
  async replace(
    clientId: string,
    previous: Pick<ClientIsolationSnapshotEntity, 'revision'> | null,
    observation: IsolationObservation,
  ): Promise<boolean> {
    if (!previous) {
      const { raw } = await this.snapshots
        .createQueryBuilder()
        .insert()
        .into(ClientIsolationSnapshotEntity)
        .values({ clientId, ...observation })
        .orIgnore()
        .returning(['client_id'])
        .execute();

      return Array.isArray(raw) && raw.length > 0;
    }

    const { affected } = await this.snapshots
      .createQueryBuilder()
      .update(ClientIsolationSnapshotEntity)
      .set(observation)
      .where(
        previous.revision === null || previous.revision === undefined
          ? 'client_id = :clientId AND revision IS NULL'
          : 'client_id = :clientId AND revision = :revision',
        { clientId, revision: previous.revision },
      )
      .execute();

    return (affected ?? 0) > 0;
  }
}
