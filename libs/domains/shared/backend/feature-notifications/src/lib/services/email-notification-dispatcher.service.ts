import { EmailService } from '@forepath/shared/backend/util-email';
import { recordSharedCounter } from '@forepath/shared/backend/util-otel';
import { enqueueUnitJob } from '@forepath/shared/backend/util-queue';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { Queue } from 'bullmq';

import {
  EMAIL_DELIVER_JOB_NAME,
  EMAIL_DELIVER_MAX_ATTEMPTS,
  EMAIL_DELIVER_REMOVE_ON_COMPLETE,
  EMAIL_DELIVER_REMOVE_ON_FAIL,
  NOTIFICATIONS_MODULE_OPTIONS,
} from '../constants/notification.constants';
import type { EmailDeliverJobPayload, EmailPublishContext } from '../interfaces/notification.interfaces';
import type { NotificationsModuleOptions } from '../interfaces/notifications-module.options';
import { assertEmailDeliveryAllowed } from '../utils/assert-email-delivery-allowed';
import { normalizeEmailCc } from '../utils/normalize-email-cc';
import { resolveEmailEventId } from '../utils/resolve-email-event-id';
import { sealEmailTemplateContext } from '../utils/seal-email-template-context';

@Injectable()
export class EmailNotificationDispatcherService {
  private readonly logger = new Logger(EmailNotificationDispatcherService.name);

  constructor(
    @Inject(NOTIFICATIONS_MODULE_OPTIONS) private readonly options: NotificationsModuleOptions,
    private readonly queue: Queue,
    @Optional() private readonly emailService?: EmailService,
  ) {}

  async publish(context: EmailPublishContext): Promise<void> {
    if (!this.options.email) {
      this.logger.debug(`Email channel not configured; skipping ${context.eventType}`);

      return;
    }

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

    await enqueueUnitJob({
      queue: this.queue,
      jobName: EMAIL_DELIVER_JOB_NAME,
      payload,
      jobIdNamespace: 'email',
      jobIdParts: [payload.eventId, payload.templateKey, payload.to],
      opts: {
        attempts: EMAIL_DELIVER_MAX_ATTEMPTS,
        removeOnComplete: EMAIL_DELIVER_REMOVE_ON_COMPLETE,
        removeOnFail: EMAIL_DELIVER_REMOVE_ON_FAIL,
      },
    });

    recordSharedCounter('notifications.events.published_total', {
      channel: 'email',
      event_type: context.eventType,
      ...(this.options.applicationId ? { app: this.options.applicationId } : {}),
    });
  }

  publishFireAndForget(context: EmailPublishContext): void {
    void this.publish(context).catch((error: Error) => {
      this.logger.warn(`Failed to enqueue email ${context.eventType}: ${error.message}`);
    });
  }
}
