import type { CustomerTaskSeverity } from '../addons/customer-tasks.types';

/** A state of services that lasts until somebody acts. It ends by itself when the query no longer finds the service. */
export interface ServiceCondition {
  /**
   * For example `antivirus_threats`. It is the task `decabill.services.antivirus_threats` in the action center and
   * `service.antivirus_threats` for customers. Consoles and hidden tasks know it, so it never changes.
   */
  readonly name: string;
  readonly severity: CustomerTaskSeverity;
  /** Access tokens without this permission do not see the task. */
  readonly scope: string;
  /** Customers cannot do anything about it. */
  readonly staffOnly?: boolean;
  /**
   * SQL that reads stored data only and never asks a server. It returns one row per service with `item_id`, `count`
   * (or NULL) and `at`, and has to filter by the tenant, which is `$1`.
   */
  readonly select: string;
}
