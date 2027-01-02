export type CustomerTaskSeverity = 'info' | 'warning' | 'danger';

export type CustomerTaskParams = Record<string, string | number | null>;

/** Something the customer can act on themselves. The console words it by `type`; the server sends facts only. */
export interface CustomerTask {
  /** `<area>.<condition>`; tasks of add-ons start with their module key (`<moduleKey>.<condition>`). */
  type: string;
  /** Record the task is about; together with `type` it identifies the task. */
  itemId: string;
  severity: CustomerTaskSeverity;
  occurredAt: string | null;
  params: CustomerTaskParams;
}

export interface CustomerTaskView extends CustomerTask {
  /** Checked off by the customer until then; null while open. */
  checkedUntil: string | null;
}

export interface CustomerTaskContext {
  tenantId: string;
  /** The signed-in user. Every query is limited to records of this user, whatever their role is. */
  userId: string;
  now: Date;
  /** Maximum number of tasks per type. */
  limit: number;
  /** Whether the caller may see data of this scope (personal access tokens); undefined: everything of their own. */
  mayRead: (scope: string) => boolean;
}

/** Service of the customer with the add-on active: what an add-on may report tasks for. */
export interface CustomerTaskService {
  itemId: string;
  subscriptionId: string;
  name: string;
}

export interface AddonCustomerTasksContext {
  tenantId: string;
  userId: string;
  now: Date;
  /** Maximum number of tasks to return. */
  limit: number;
  /** The user's own live services with this add-on active (never empty, no suspended ones). */
  services: readonly CustomerTaskService[];
}

/** Task reported by an add-on; `serviceItemId` must be one of the services of the context. */
export interface AddonCustomerTask extends Omit<CustomerTask, 'params'> {
  serviceItemId: string;
  /** Read scope of the data in the task (`<area>:read`): access tokens without it do not see the task. */
  scope: string;
  params?: CustomerTaskParams;
}
