import { ForbiddenException } from '@nestjs/common';

import { BackupAccessService } from '../services/backup-access.service';

/** Access checks for one service. What a test needs differently goes into the options. */
export function accessTo(
  options: { owner?: string; suspended?: boolean; module?: string; status?: string; offered?: boolean } = {},
): BackupAccessService {
  const item = {
    id: 'item',
    subscriptionId: 'sub',
    provisioningStatus: 'active',
    providerReference: 'x',
    suspendedAt: options.suspended ? new Date() : null,
  };

  return new BackupAccessService(
    { findById: async () => ({ id: 'sub', userId: options.owner ?? 'alice', status: 'active' }) } as never,
    { findByIdAndSubscriptionId: async () => item, findByIdWithRelations: async () => item } as never,
    {
      findActiveBySubscriptionId: async () => [
        {
          status: options.status ?? 'active',
          addon: { implementationType: 'module', moduleKey: options.module ?? 'backup-manager' },
        },
      ],
    } as never,
    {
      assertAvailable: async () => {
        if (options.offered === false) throw new ForbiddenException({ code: 'ADDON_NOT_OFFERED' });
      },
    } as never,
  );
}
