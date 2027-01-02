import { getTenantId, readIncomingTenantIdFromHandshake, runWithTenantId } from '@forepath/shared/backend';
import { LiveModule } from '@forepath/shared/backend/util-live';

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
