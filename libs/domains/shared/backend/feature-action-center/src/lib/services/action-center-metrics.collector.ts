import { setGauge, shouldCollectOtelDbMetrics } from '@forepath/shared/backend/util-otel/metrics';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import { ACTION_CENTER_MODULE_OPTIONS, readActionCenterMetricsIntervalMs } from '../constants/action-center.constants';
import type { ActionCenterModuleOptions } from '../interfaces/action-center-module.options';

import { ActionCenterService } from './action-center.service';

/** First collection shortly after start (keeps the boot phase free of extra queries). */
const INITIAL_DELAY_MS = 15_000;

type SeriesAttrs = Record<string, string>;

/**
 * Opt-in (`ActionCenterModuleOptions.metrics`) OpenTelemetry gauge of open action center groups.
 *
 * Every `OTEL_ACTION_CENTER_INTERVAL_SECONDS` (default 300) it computes the snapshot of each scope and sets
 * `<gaugeName>{type, category, severity, kind[, tenant_id]}` to the group total. Only group totals are exported
 * (never items or params). Series seen before but absent now are reset to 0. Runs only when OTEL is enabled and the
 * process serves the HTTP API (workers/schedulers skip it, so replicas do not repeat the DB load).
 */
@Injectable()
export class ActionCenterMetricsCollector implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ActionCenterMetricsCollector.name);
  private initialHandle?: ReturnType<typeof setTimeout>;
  private intervalHandle?: ReturnType<typeof setInterval>;
  private running = false;
  /** Series exported so far per scope (JSON of attrs → attrs), to reset vanished groups to 0. */
  private readonly seenSeries = new Map<string, Map<string, SeriesAttrs>>();

  constructor(
    @Inject(ACTION_CENTER_MODULE_OPTIONS) private readonly options: ActionCenterModuleOptions,
    private readonly actionCenter: ActionCenterService,
  ) {}

  onModuleInit(): void {
    if (!this.options.metrics || !shouldCollectOtelDbMetrics()) {
      return;
    }

    // Module instances may be created more than once per process: collect exactly once.
    if (!this.actionCenter.claimWiring('otel-action-center-metrics')) {
      return;
    }

    const intervalMs = readActionCenterMetricsIntervalMs();

    this.initialHandle = setTimeout(() => void this.collect(), Math.min(INITIAL_DELAY_MS, intervalMs));
    this.initialHandle.unref?.();
    this.intervalHandle = setInterval(() => void this.collect(), intervalMs);
    this.intervalHandle.unref?.();
  }

  onModuleDestroy(): void {
    if (this.initialHandle) {
      clearTimeout(this.initialHandle);
      this.initialHandle = undefined;
    }

    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = undefined;
    }
  }

  /** One collection over all scopes (public for tests). Never throws. */
  async collect(): Promise<void> {
    const metrics = this.options.metrics;

    if (!metrics || this.running) {
      return;
    }

    this.running = true;

    try {
      let scopes: readonly string[];

      try {
        scopes = metrics.listScopes();
      } catch (error) {
        this.logger.warn(`Action center metrics: listing scopes failed: ${(error as Error)?.message ?? error}`);

        return;
      }

      for (const scopeKey of scopes) {
        try {
          await this.collectScope(scopeKey);
        } catch (error) {
          // Keep the previous values of this scope; next run retries.
          this.logger.warn(
            `Action center metrics collection failed in scope ${scopeKey}: ${(error as Error)?.message ?? error}`,
          );
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async collectScope(scopeKey: string): Promise<void> {
    const metrics = this.options.metrics;

    if (!metrics) {
      return;
    }

    const snapshot = await this.actionCenter.getSnapshot(scopeKey);
    const totals = new Map<string, { attrs: SeriesAttrs; total: number }>();

    for (const group of snapshot.groups) {
      const attrs: SeriesAttrs = {
        type: group.type,
        category: group.category,
        severity: group.severity,
        kind: group.kind,
        ...(metrics.tenantScoped ? { tenant_id: scopeKey } : {}),
      };
      const key = JSON.stringify(attrs);
      const existing = totals.get(key);

      totals.set(key, { attrs, total: (existing?.total ?? 0) + group.total });
    }

    const seen = this.seenSeries.get(scopeKey) ?? new Map<string, SeriesAttrs>();

    for (const [key, attrs] of seen) {
      if (!totals.has(key)) {
        setGauge(metrics.meterName, metrics.gaugeName, 0, attrs);
      }
    }

    for (const [key, entry] of totals) {
      setGauge(metrics.meterName, metrics.gaugeName, entry.total, entry.attrs);
      seen.set(key, entry.attrs);
    }

    this.seenSeries.set(scopeKey, seen);
  }
}
