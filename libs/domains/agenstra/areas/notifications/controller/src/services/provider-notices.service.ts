import { AGENSTRA_EVENTS, type AgenstraEventsApi, type ProviderNoticesApi } from '@agenstra/notifications-api';
import type {
  ProviderNotice,
  ProviderNoticeResolution,
  ProviderNotifySink,
} from '@forepath/agenstra/backend/util-contributor-host';
import { IN_APP_DELIVERY, type InAppDelivery, INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { ProviderNoticeDefaults, ProviderProblem } from '../types/provider-notices.types';
import {
  normalizeProviderKey,
  providerNoticeResolveKey,
  qualifyProviderNoticeCode,
  toProviderMessage,
  toProviderNoticeEvent,
  toProviderRecovery,
} from '../utils/provider-notices.utils';

/** Notices of cloud and import providers: the event `provider.notice` for webhooks and consoles. */
@Injectable()
export class ProviderNoticesService implements ProviderNoticesApi<ProviderNotifySink> {
  private readonly logger = new Logger(ProviderNoticesService.name);

  constructor(
    @Inject(AGENSTRA_EVENTS) private readonly events: AgenstraEventsApi,
    @Inject(IN_APP_DELIVERY) private readonly delivery: InAppDelivery,
  ) {}

  createSink(providerKey: string, defaults: ProviderNoticeDefaults = {}): ProviderNotifySink {
    const sink: ProviderNotifySink = (notice) => {
      try {
        if (notice) this.publish(providerKey, notice, defaults);
      } catch (error) {
        this.warn('Provider notice failed', error);
      }
    };

    sink.resolve = (resolution) => {
      if (!resolution) return;

      void this.resolve(providerKey, resolution, defaults).catch((error: unknown) =>
        this.warn(`Resolving the provider notice "${resolution.code}" failed`, error),
      );
    };

    return sink;
  }

  private publish(providerKey: string, notice: ProviderNotice, defaults: ProviderNoticeDefaults): void {
    const problem = this.findProblem(providerKey, notice, defaults);

    if (problem) this.events.publish('provider.notice', toProviderNoticeEvent(problem, notice));
  }

  /** The event and the recovery are only sent when something was open. A repeated "all good" stays silent. */
  private async resolve(
    providerKey: string,
    resolution: ProviderNoticeResolution,
    defaults: ProviderNoticeDefaults,
  ): Promise<void> {
    const problem = this.findProblem(providerKey, resolution, defaults);

    if (!problem) return;

    const { clientId, code } = problem;
    const resolveKey = providerNoticeResolveKey(code, clientId);
    const message = toProviderMessage(resolution.recovery?.defaultMessage);
    const recovery = message && toProviderRecovery(problem, message);
    const resolvedCount = await this.delivery.resolve(INSTANCE_SCOPE_KEY, resolveKey, recovery);

    if (resolvedCount > 0) {
      this.events.publish('provider.notice_resolved', {
        clientId: clientId ?? undefined,
        data: { providerKey: problem.providerKey, code, clientId, resolveKey, resolvedCount },
      });
    }
  }

  private findProblem(
    providerKey: string,
    { code, clientId }: { code: string; clientId?: string | null },
    defaults: ProviderNoticeDefaults,
  ): ProviderProblem | null {
    const key = normalizeProviderKey(providerKey);
    const qualified = qualifyProviderNoticeCode(providerKey, code);

    if (!key || !qualified) {
      this.logger.warn(`Dropped a provider notice with an invalid code from "${String(providerKey)}"`);

      return null;
    }

    // A provider that runs for one workspace cannot address another one
    return { providerKey: key, code: qualified, clientId: defaults.clientId ?? clientId ?? null };
  }

  private warn(message: string, error: unknown): void {
    this.logger.warn(`${message}: ${(error as Error)?.message ?? error}`);
  }
}
