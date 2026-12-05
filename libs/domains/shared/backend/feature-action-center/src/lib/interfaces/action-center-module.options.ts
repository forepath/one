export interface ActionCenterModuleOptions {
  /** Product id stored with silences and used in socket rooms / Valkey keys (`decabill`, `agenstra`). */
  applicationId: 'agenstra' | 'decabill';
  /** Scope of the current request / job (Decabill: tenant id, Agenstra: instance key). */
  resolveScopeKey: () => string;
  /**
   * Runs `fn` with `scopeKey` active (Decabill binds the tenant so repositories stay tenant-scoped).
   * Defaults to calling `fn` directly.
   */
  runInScope?: <T>(scopeKey: string, fn: () => Promise<T>) => Promise<T>;
  /**
   * Register the global interceptor that signals a change after every successful mutating HTTP request
   * (POST/PUT/PATCH/DELETE). Default `true`.
   */
  trackHttpMutations?: boolean;
  /**
   * Opt-in OpenTelemetry gauge of open action center groups (see `ActionCenterMetricsCollector`).
   * Only collected when OTEL is enabled and the process serves the HTTP API.
   */
  metrics?: ActionCenterMetricsOptions;
}

export interface ActionCenterMetricsOptions {
  /** Product meter, e.g. `forepath.decabill`. */
  meterName: string;
  /** Gauge name, e.g. `decabill.action_center.items`. */
  gaugeName: string;
  /** Scopes to collect (Decabill: configured tenants, Agenstra: the instance scope). */
  listScopes: () => readonly string[];
  /** Adds `tenant_id` (= scope key) to every series; only for tenant-scoped products. Default `false`. */
  tenantScoped?: boolean;
}
