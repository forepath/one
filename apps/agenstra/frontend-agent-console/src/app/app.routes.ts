import { Route } from '@angular/router';
import { createAgentConsoleRoutes } from '@forepath/agenstra/frontend/feature-agent-console';
import { adminOnlyGuard, authGuard } from '@forepath/identity/frontend';
import { createQueuesRoutes } from '@forepath/queues-console';

/** All pages of the console: its own ones and those of the areas. */
export const appRoutes: Route[] = createAgentConsoleRoutes([...createQueuesRoutes([authGuard, adminOnlyGuard])]);
