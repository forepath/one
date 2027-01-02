import {
  NODE_AGENTS,
  NODE_EXECUTION,
  type NodeAgentsApi,
  type NodeExecutionApi,
} from '@forepath/decabill/backend/util-contributor-host';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { ALERT_HOST_METRICS_SCRIPT } from '../constants/alert-host-script.constants';
import { ALERT_HOST_SAMPLE_INTERVAL_MS, ALERT_PURPOSE } from '../constants/alert-manager.constants';
import { ALERT_SETTINGS } from '../constants/alert-manager.settings';
import { AlertHostSamplesRepository } from '../repositories/alert-host-samples.repository';
import { parseHostMetrics, withAverageCpu } from '../utils/alert-host-script.utils';
import { forEachParallel } from '../utils/for-each-parallel.utils';

import { AlertAccessService } from './alert-access.service';

const SCRIPT_TIMEOUT_MS = 30_000;
/** An older reading says too little about now. */
const CPU_AVERAGE_MAX_MS = 20 * 60_000;
/** Unreachable servers are asked again after this time only. */
const RETRY_AFTER_MS = 15 * 60_000;

/** Collects server metrics over SSH where no node agent reports them. */
@Injectable()
export class AlertHostSamplesService {
  private readonly logger = new Logger(AlertHostSamplesService.name);
  private readonly unreachableUntil = new Map<string, number>();

  constructor(
    private readonly samples: AlertHostSamplesRepository,
    private readonly access: AlertAccessService,
    @Inject(NODE_AGENTS) private readonly agents: NodeAgentsApi,
    @Inject(NODE_EXECUTION) private readonly node: NodeExecutionApi,
    @Inject(ALERT_SETTINGS.token) private readonly settings: SettingsOf<typeof ALERT_SETTINGS>,
  ) {}

  async collectTenant(now: Date): Promise<void> {
    const items = await this.access.runningServices();
    const enrolled = await this.agents.findEnrolledServiceIds(items.map((item) => item.id));

    await forEachParallel(items, this.settings.concurrency, async (item) => {
      if ((this.unreachableUntil.get(item.id) ?? 0) > now.getTime()) return;

      try {
        if (enrolled.has(item.id) && (await this.agentReports(item.id, now))) return;

        if (!(await this.node.canExecute(item))) return;

        const result = await this.node.exec(item, ALERT_HOST_METRICS_SCRIPT, {
          purpose: ALERT_PURPOSE,
          script: true,
          timeoutMs: SCRIPT_TIMEOUT_MS,
        });
        const metrics = parseHostMetrics(result.stdout, now);

        if (!metrics) throw new Error('No usable values');

        const recent = await this.samples.listInRange(item.id, new Date(now.getTime() - CPU_AVERAGE_MAX_MS), now);

        await this.samples.addSample(item.id, now, withAverageCpu(metrics, recent.at(-1)?.metrics));
        this.unreachableUntil.delete(item.id);
      } catch (error) {
        this.unreachableUntil.set(item.id, now.getTime() + RETRY_AFTER_MS);
        this.logger.warn(`Server metrics of ${item.id} not collected: ${(error as Error).message}`);
      }
    });
  }

  /** An agent that stopped reporting is replaced by the add-on until it is back. */
  private async agentReports(itemId: string, now: Date): Promise<boolean> {
    const from = new Date(now.getTime() - 2 * ALERT_HOST_SAMPLE_INTERVAL_MS);

    return (await this.agents.findLastReport(itemId, from, now)) !== null;
  }
}
