import { INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import { ActionCenterModule } from '@forepath/shared/backend';

/** Shared action center engine for Agenstra: one instance-wide scope (no tenants). */
export const agenstraActionCenterModule = ActionCenterModule.register({
  applicationId: 'agenstra',
  resolveScopeKey: () => INSTANCE_SCOPE_KEY,
  // OTEL gauge agenstra.action_center.items (only when OTEL is enabled and the process serves HTTP).
  metrics: {
    meterName: 'forepath.agenstra',
    gaugeName: 'agenstra.action_center.items',
    listScopes: () => [INSTANCE_SCOPE_KEY],
  },
});
