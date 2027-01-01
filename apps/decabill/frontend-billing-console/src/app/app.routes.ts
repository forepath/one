import { Route } from '@angular/router';
import { createBillingConsoleRoutes } from '@forepath/decabill/frontend/feature-billing-console';
import { adminOnlyGuard, authGuard } from '@forepath/identity/frontend';
import { createQueuesRoutes } from '@forepath/queues-console';

/** All pages of the console: its own ones and those of the areas. */
export const appRoutes: Route[] = createBillingConsoleRoutes([...createQueuesRoutes([authGuard, adminOnlyGuard])]);
