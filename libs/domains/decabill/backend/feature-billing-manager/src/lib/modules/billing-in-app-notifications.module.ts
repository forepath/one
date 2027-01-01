import {
  getTenantId,
  InAppNotificationsModule,
  readIncomingTenantIdFromHandshake,
  runWithTenantId,
} from '@forepath/shared/backend';
import { LiveModule } from '@forepath/shared/backend/util-live';

/** Shared in-app notification engine for Decabill (relay + cross-process bus); one instance per process. */
export const billingInAppNotificationsModule = InAppNotificationsModule.register({ applicationId: 'decabill' });

/** Live updates of the console, each tenant for itself. */
export const billingLiveModule = LiveModule.forRoot({
  applicationId: 'decabill',
  scopeOfConnection: ({ headers, auth }) => {
    const tenantId = readIncomingTenantIdFromHandshake(headers, auth);

    return tenantId ? { scopeKey: tenantId, tenantId } : null;
  },
  currentScope: () => getTenantId(),
  runInScope: (tenantId, task) => runWithTenantId(tenantId, task),
});
