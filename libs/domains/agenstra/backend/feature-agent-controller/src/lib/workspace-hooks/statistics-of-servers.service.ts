import type { ProvisionedServerListener, ProvisionedServerRecord } from '@agenstra/provisioning-api';
import { Injectable } from '@nestjs/common';

import { StatisticsEntityType } from '../entities/statistics-entity-event.entity';
import { StatisticsService } from '../services/statistics.service';

/** Counts ordered and deleted servers. */
@Injectable()
export class StatisticsOfServersService implements ProvisionedServerListener {
  constructor(private readonly statistics: StatisticsService) {}

  async onCreated(server: ProvisionedServerRecord, userId?: string): Promise<void> {
    const { id, clientId, providerType, serverId, serverName, publicIp, privateIp, providerMetadata } = server;

    await this.statistics.recordEntityCreated(
      StatisticsEntityType.PROVISIONING_REFERENCE,
      id,
      { clientId, providerType, serverId, serverName, publicIp, privateIp, providerMetadata },
      userId,
    );
  }

  async onRemoved({ id }: ProvisionedServerRecord, userId?: string): Promise<void> {
    await this.statistics.recordEntityDeleted(StatisticsEntityType.PROVISIONING_REFERENCE, id, userId);
  }
}
