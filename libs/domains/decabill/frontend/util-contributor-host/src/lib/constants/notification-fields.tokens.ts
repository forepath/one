import { InjectionToken, type Type } from '@angular/core';

/** Recipient and carbon copies of one route. Use it with the directive of the console. */
export const NOTIFICATION_ROUTE_FIELDS = new InjectionToken<Type<unknown>>('DECABILL_NOTIFICATION_ROUTE_FIELDS');
/** The routes of a customer for all subjects. */
export const NOTIFICATION_ROUTING_FIELDS = new InjectionToken<Type<unknown>>('DECABILL_NOTIFICATION_ROUTING_FIELDS');
/** What the signed-in person wants to see, shown in the notification center. */
export const NOTIFICATION_PREFERENCES = new InjectionToken<Type<unknown>>('DECABILL_NOTIFICATION_PREFERENCES');
