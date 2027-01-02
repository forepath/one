import type { NotificationsApi } from '@decabill/notifications-api';
import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend/util-http-context';

/** Hands every event to `publish` of the given object, together with the current tenant. */
export function createEvents({ publish }: { publish: (event: object) => unknown }): NotificationsApi {
  const events: NotificationsApi = {
    publish: (type, data, userId) => void publish({ type, scopeKey: getTenantIdOrDefault(), clientId: userId, data }),
    publishInTenant: (tenantId, type, data, userId) => {
      const payload = { tenantId, ...data };

      if (tenantId) runWithTenantId(tenantId, () => events.publish(type, payload, userId));
      else events.publish(type, payload, userId);
    },
    addListener: () => () => undefined,
  };

  return events;
}
