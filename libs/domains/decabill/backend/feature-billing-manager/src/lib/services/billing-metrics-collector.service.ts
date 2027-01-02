import { FILES_API, type FilesApi } from '@decabill/files-api';
import { parseConfiguredTenants, runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { shouldCollectOtelDbMetrics } from '@forepath/shared/backend/util-otel';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { METRICS_COLLECTORS } from '../metrics/collectors/metrics-collectors.constants';
import type { MetricsCollector } from '../metrics/metrics-collector.types';
import { TenantGaugesService } from '../metrics/tenant-gauges.service';

const POLL_INTERVAL_MS = 60_000;

/**
 * Polls tenant gauges of the billing domain (meter `forepath.decabill`, label `tenant_id` on every tenant gauge).
 * Runs only in processes that serve the HTTP API (`shouldCollectOtelDbMetrics`); every query is a tenant-scoped
 * aggregate (counts / sums) except the unbilled total of the invoices. One collector per business area.
 */
@Injectable()
export class BillingMetricsCollectorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BillingMetricsCollectorService.name);
  private intervalHandle: NodeJS.Timeout | undefined;

  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly gauges: TenantGaugesService,
    @Inject(FILES_API) private readonly storedFiles: FilesApi,
  ) {}

  onModuleInit(): void {
    if (!shouldCollectOtelDbMetrics()) {
      return;
    }

    void this.collectMetrics();
    this.intervalHandle = setInterval(() => {
      void this.collectMetrics();
    }, POLL_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = undefined;
    }
  }

  private async collectMetrics(): Promise<void> {
    const tenants = parseConfiguredTenants();

    for (const tenantId of tenants) {
      try {
        await runWithTenantId(tenantId, async () => {
          // One failing area (e.g. a missing table during a rollout) must not hide the others.
          for (const type of METRICS_COLLECTORS) {
            const collector: MetricsCollector = this.moduleRef.get(type, { strict: false });

            try {
              await collector.collect(tenantId);
            } catch (error) {
              this.logger.warn(
                `Failed to collect billing OTEL ${collector.area} metrics for tenant ${tenantId}: ${(error as Error).message}`,
              );
            }
          }
        });
      } catch (error) {
        this.logger.warn(`Failed to collect billing OTEL metrics for tenant ${tenantId}: ${(error as Error).message}`);
      }
    }

    try {
      // Registry rows of every tenant are backfilled by one global job.
      this.gauges.set('decabill.stored_files.pending_backfill', await this.storedFiles.countPendingBackfill());
    } catch (error) {
      this.logger.warn(`Failed to collect stored file OTEL metrics: ${(error as Error).message}`);
    }
  }
}
