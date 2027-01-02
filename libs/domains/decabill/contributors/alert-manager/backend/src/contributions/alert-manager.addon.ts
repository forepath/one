import {
  type BillingAddonModule,
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { ALERT_ADDON_KEY, ALERT_DISPLAY_NAME, ALERT_MODULE_KEY } from '../constants/alert-manager.constants';
import { AlertChannelsRepository } from '../repositories/alert-channels.repository';
import { AlertRulesRepository } from '../repositories/alert-rules.repository';
import { AlertAccessService } from '../services/alert-access.service';
import { AlertRulesService } from '../services/alert-rules.service';

type Context<K extends 'provision' | 'teardown'> = Parameters<NonNullable<BillingAddonModule[K]>>[0];

/** First-party add-on Alerts. Nothing is installed on the server. */
@Injectable()
export class AlertManagerAddon implements BillingAddonModule {
  readonly key = ALERT_MODULE_KEY;
  readonly displayName = ALERT_DISPLAY_NAME;
  // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
  readonly integratedCatalogAddon: BillingAddonModule['integratedCatalogAddon'] = {
    key: ALERT_ADDON_KEY,
    name: ALERT_DISPLAY_NAME,
    description: 'Alerts on server metrics and usage by email, webhook, Slack, Discord and Microsoft Teams.',
    compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  };

  constructor(
    private readonly access: AlertAccessService,
    private readonly channels: AlertChannelsRepository,
    private readonly ruleRows: AlertRulesRepository,
    private readonly rules: AlertRulesService,
  ) {}

  /** The predefined rules appear with the first check; the default channel has to exist before. */
  async provision(ctx: Context<'provision'>): Promise<void> {
    const context = ctx.subscriptionItemId ? await this.access.find(ctx.subscriptionId, ctx.subscriptionItemId) : null;

    if (context) await this.channels.ensureLogin(context.ownerUserId);
  }

  /** Running alerts end; rules, presets and the history stay for a later activation. */
  async teardown(ctx: Context<'teardown'>): Promise<void> {
    if (!ctx.subscriptionItemId) return;

    for (const rule of await this.ruleRows.listByItem(ctx.subscriptionItemId)) {
      if (rule.state !== 'ok') await this.rules.reset(rule, 'service_ended');
    }
  }
}
