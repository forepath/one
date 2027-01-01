import type { AnyJobDefinition } from './job-definition';

/** How an application with tenants gives each job its tenant. */
export interface JobScope {
  /** Calls `visit` once per tenant, inside that tenant. The returned fields become part of every payload. */
  each(visit: (fields: Record<string, unknown>) => Promise<void>): Promise<void>;
  /** Runs work inside the tenant named in the payload. */
  within(
    definition: AnyJobDefinition,
    payload: Record<string, unknown>,
    work: () => Promise<void>,
    jobId: string,
  ): Promise<void>;
  /** Fields without which a job of a tenant must not be enqueued. */
  requiredFields: readonly string[];
  refreshSettings?(): Promise<void>;
}

export const JOB_SCOPE = Symbol('JOB_SCOPE');

/** Applications without tenants: everything runs once. */
export const applicationJobScope: JobScope = {
  requiredFields: [],
  each: (visit) => visit({}),
  within: (_definition, _payload, work) => work(),
};
