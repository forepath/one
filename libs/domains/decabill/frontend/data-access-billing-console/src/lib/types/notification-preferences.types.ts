/** Own live-notification preferences of an admin / manager (`GET /notification-preferences`). */
export interface NotificationPreferences {
  /** Receive live notifications about customers' services, payments and documents (default true). */
  customerEvents: boolean;
}

/** Body of `PATCH /notification-preferences` (omitted fields stay unchanged). */
export type UpdateNotificationPreferencesDto = Partial<NotificationPreferences>;
