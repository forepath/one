import type { EmailDelivery, EmailPublishContext } from '@forepath/notification-delivery-api';
import { EmailService } from '@forepath/shared/backend/util-email';
import { recordSharedCounter } from '@forepath/shared/backend/util-otel';
import { JobEnqueuer } from '@forepath/shared/backend/util-queue';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { NOTIFICATION_DELIVERY_OPTIONS } from '../constants/notification-delivery.tokens';
import { emailDeliverJob } from '../jobs/email-deliver.job';
import type { EmailDeliverJobPayload } from '../types/delivery.types';
import type { ResolvedDeliveryOptions } from '../types/notification-delivery-options.types';
import { assertEmailDeliveryAllowed } from '../utils/email-allowed.utils';
import { normalizeEmailCc } from '../utils/email-cc.utils';
import { resolveEmailEventId } from '../utils/email-event-id.utils';
import { sealEmailTemplateContext } from '../utils/email-secrets.utils';

@Injectable()
export class EmailNotificationDispatcherService implements EmailDelivery {
  private readonly logger = new Logger(EmailNotificationDispatcherService.name);

  constructor(
    @Inject(NOTIFICATION_DELIVERY_OPTIONS) private readonly options: ResolvedDeliveryOptions,
    private readonly jobs: JobEnqueuer,
    @Optional() private readonly emailService?: EmailService,
  ) {}

  async publish(context: EmailPublishContext): Promise<void> {
    if (this.emailService && !this.emailService.isEnabled()) {
      this.logger.debug(`SMTP disabled; skipping email ${context.eventType} to ${context.to}`);

      return;
    }

    assertEmailDeliveryAllowed(this.options.email, context.eventType, context.templateKey);

    const eventId = resolveEmailEventId(context.correlationId);
    const sealed = sealEmailTemplateContext(context.templateContext);
    const cc = normalizeEmailCc(context.to, context.cc);
    const payload: EmailDeliverJobPayload = {
      eventId,
      eventType: context.eventType,
      scopeKey: context.scopeKey,
      to: context.to,
      ...(cc.length ? { cc } : {}),
      templateKey: context.templateKey,
      templateContext: sealed.templateContext,
      ...(sealed.encryptedTemplateSecrets ? { encryptedTemplateSecrets: sealed.encryptedTemplateSecrets } : {}),
      attachments: context.attachments,
      ...(context.language ? { language: context.language } : {}),
      attempt: 1,
    };

    await this.jobs.enqueue(emailDeliverJob, payload);

    recordSharedCounter('notifications.events.published_total', {
      channel: 'email',
      event_type: context.eventType,
      ...(this.options.applicationId ? { app: this.options.applicationId } : {}),
    });
  }
}
