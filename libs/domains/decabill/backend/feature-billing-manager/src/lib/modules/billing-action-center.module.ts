import {
  ActionCenterModule,
  getTenantIdOrDefault,
  parseConfiguredTenants,
  runWithTenantId,
} from '@forepath/shared/backend';

/** Shared action center engine for Decabill: one scope per tenant, sources run tenant-bound. */
export const billingActionCenterModule = ActionCenterModule.register({
  applicationId: 'decabill',
  resolveScopeKey: () => getTenantIdOrDefault(),
  runInScope: (scopeKey, fn) => runWithTenantId(scopeKey, fn),
  // OTEL gauge decabill.action_center.items per configured tenant (only when OTEL is enabled and the process serves HTTP).
  metrics: {
    meterName: 'forepath.decabill',
    gaugeName: 'decabill.action_center.items',
    listScopes: () => parseConfiguredTenants(),
    tenantScoped: true,
  },
});
