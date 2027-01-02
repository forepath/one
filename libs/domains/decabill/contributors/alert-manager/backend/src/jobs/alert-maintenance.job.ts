import type { ContributorJobContext } from '@forepath/decabill/backend/util-contributor-host';
import type { ContributorJobHandler } from '@forepath/shared/backend/util-contributors';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable } from '@nestjs/common';

import { ALERT_SETTINGS } from '../constants/alert-manager.settings';
import { AlertDeliveriesRepository } from '../repositories/alert-deliveries.repository';
import { AlertHostSamplesRepository } from '../repositories/alert-host-samples.repository';
import { AlertIncidentsRepository } from '../repositories/alert-incidents.repository';
import { AlertDeliveryService } from '../services/alert-delivery.service';
import { AlertLimitsService } from '../services/alert-limits.service';

const DAY_MS = 86_400_000;
const SAMPLE_RETENTION_DAYS = 30;

/** Queues messages again whose job got lost, and deletes what is older than the history. */
@Injectable()
export class AlertMaintenanceJob implements ContributorJobHandler<ContributorJobContext> {
  constructor(
    private readonly incidents: AlertIncidentsRepository,
    private readonly messages: AlertDeliveriesRepository,
    private readonly samples: AlertHostSamplesRepository,
    private readonly delivery: AlertDeliveryService,
    private readonly limits: AlertLimitsService,
    @Inject(ALERT_SETTINGS.token) private readonly settings: SettingsOf<typeof ALERT_SETTINGS>,
  ) {}

  async run({ now }: ContributorJobContext): Promise<void> {
    await this.delivery.requeueStale(now);
    await this.limits.cleanUp(now);

    const before = new Date(now.getTime() - this.settings.historyDays * DAY_MS);

    await this.incidents.deleteResolvedBefore(before);
    await this.messages.deleteFinishedBefore(before);
    await this.samples.deleteSamplesBefore(new Date(now.getTime() - SAMPLE_RETENTION_DAYS * DAY_MS));
  }
}
