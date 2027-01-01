import { InjectionToken } from '@angular/core';

export interface QueuesEnvironment {
  /** Base REST API URL (no trailing slash). */
  apiUrl: string;
  /** Path of the routes below it, such as `admin/queues`. */
  basePath: string;
}

export const QUEUES_ENVIRONMENT = new InjectionToken<QueuesEnvironment>('QueuesEnvironment');
