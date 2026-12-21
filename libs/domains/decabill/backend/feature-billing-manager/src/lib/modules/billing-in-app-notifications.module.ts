import { InAppNotificationsModule } from '@forepath/shared/backend';

/** Shared in-app notification engine for Decabill (relay + cross-process bus); one instance per process. */
export const billingInAppNotificationsModule = InAppNotificationsModule.register({ applicationId: 'decabill' });
