import { TENANTS, type TenantsApi } from '@decabill/platform-api';
import {
  DEFAULT_TENANT,
  defineJob,
  enabledBySetting,
  type JobFinder,
  type JobRunner,
  runWithTenantId,
} from '@forepath/shared/backend';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { DatevExportScope } from '../constants/datev-export.constants';
import { type DatevExportUnitPayload } from '../queue/datev-export.payload';
import { DatevExportConfigService } from '../services/datev-export-config.service';
import { DatevExportJobHandler } from '../services/datev-export.job-handler';

@Injectable()
export class DatevExportFinder implements JobFinder<DatevExportUnitPayload> {
  private readonly logger = new Logger(DatevExportFinder.name);

  constructor(
    @Inject(TENANTS) private readonly tenants: TenantsApi,
    private readonly config: DatevExportConfigService,
    private readonly handler: DatevExportJobHandler,
  ) {}

  async find(): Promise<DatevExportUnitPayload[]> {
    if (!this.config.isEnabled()) {
      return [];
    }

    const month = { ...this.handler.resolvePreviousMonth(), triggeredBy: 'scheduler' };
    const found: DatevExportUnitPayload[] = [];

    for (const tenantId of this.tenants.getConfiguredTenants()) {
      if (!this.config.resolveForTenant(tenantId)) {
        this.logger.warn(`Skipping DATEV export for tenant ${tenantId}: configuration incomplete`);
        continue;
      }

      found.push({ tenantId, scope: DatevExportScope.TENANT, ...month });
    }

    if (this.config.isUnifiedExportEnabled()) {
      found.push({ tenantId: DEFAULT_TENANT, scope: DatevExportScope.UNIFIED, ...month });
    }

    const due: DatevExportUnitPayload[] = [];

    for (const unit of found) {
      if (!(await this.handler.shouldSkipExport(unit.scope, unit.tenantId, unit.year, unit.month))) due.push(unit);
    }

    return due;
  }
}

@Injectable()
export class DatevExportRunner implements JobRunner<DatevExportUnitPayload> {
  private readonly logger = new Logger(DatevExportRunner.name);

  constructor(
    private readonly config: DatevExportConfigService,
    private readonly handler: DatevExportJobHandler,
  ) {}

  async run(payload: DatevExportUnitPayload): Promise<void> {
    if (!this.config.isEnabled()) {
      this.logger.debug('DATEV export is switched off');

      return;
    }

    // The export across all tenants belongs to none of them.
    await (payload.scope === DatevExportScope.TENANT
      ? runWithTenantId(payload.tenantId, () => this.handler.runUnit(payload))
      : this.handler.runUnit(payload));
  }
}

/** DATEV files of the previous month, per tenant or for all tenants together. */
export const datevExportJob = defineJob<DatevExportUnitPayload>({
  name: 'datev-export',
  queue: 'output',
  schedule: {
    cron: '0 0 1 * *',
    setting: 'BILLING_DATEV_EXPORT_CRON',
    tz: 'Europe/Berlin',
    tzSetting: 'BILLING_DATEV_EXPORT_TIMEZONE',
    enabled: enabledBySetting('BILLING_DATEV_EXPORT_ENABLED', true),
  },
  find: DatevExportFinder,
  run: DatevExportRunner,
  id: ({ scope, tenantId, year, month }) => {
    const period = `${year}-${String(month).padStart(2, '0')}`;

    return scope === DatevExportScope.UNIFIED
      ? ['datev-export:unified', period]
      : ['datev-export:tenant', tenantId, period];
  },
  timeout: '60m',
  visible: ['scope', 'year', 'month'],
});
