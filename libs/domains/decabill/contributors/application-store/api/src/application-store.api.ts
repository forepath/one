import type { AppStoreProjectRef } from './types/application-store-api.types';

/** Read only and without values or secrets. The calling add-on authorizes its users. */
export interface ApplicationStoreApi {
  /** Installed applications of a service (without the shared ingress). */
  listProjects(itemId: string): Promise<AppStoreProjectRef[]>;
}
