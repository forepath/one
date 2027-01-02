/** Numbers of one business area for the monitoring, collected every minute for each tenant. */
export interface MetricsCollector {
  /** Named in the log when it fails. */
  readonly area: string;
  /** Runs in the context of the tenant. */
  collect(tenantId: string): Promise<void>;
}
