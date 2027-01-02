import type { AlertIncidentStatus } from './alert-manager.types';

export interface AlertIncidentFilter {
  userId?: string;
  subscriptionItemId?: string;
  status?: AlertIncidentStatus;
}
