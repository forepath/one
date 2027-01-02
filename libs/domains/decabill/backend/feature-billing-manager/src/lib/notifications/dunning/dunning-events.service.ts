import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { DunningNoticeEntity } from '../../dunning/entities/dunning-notice.entity';
import type { DocumentSentContext } from '../types/event-context.types';
import { toDocumentSentPayload } from '../utils/event-values.utils';

import type { DunningEventType } from './dunning-events.types';

@Injectable()
export class DunningEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: DunningEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }

  /** The block belongs to the profile, so whoever watches the profile hears of it. */
  publishCustomerBlocked(userId: string, dunningBlocked: boolean): void {
    this.events.publish('customer_profile.updated', { userId, dunningBlocked }, userId);
  }

  /** Tenant dunning levels replaced or reset; level names and notice texts stay out. */
  publishDunningLevelsUpdated(view: {
    reset: boolean;
    defaults: boolean;
    levels: Array<{
      level: number;
      daysAfterPrevious: number;
      paymentDeadlineDays: number;
      costReimbursement: number;
    }>;
  }): void {
    this.events.publish('dunning_level.updated', {
      reset: view.reset,
      defaults: view.defaults,
      levels: view.levels.map((level) => ({
        level: level.level,
        daysAfterPrevious: level.daysAfterPrevious,
        paymentDeadlineDays: level.paymentDeadlineDays,
        costReimbursement: Number(level.costReimbursement),
      })),
    });
  }

  publishDunningNoticeSent(
    notice: Pick<DunningNoticeEntity, 'id' | 'number' | 'invoiceId' | 'level' | 'userId'>,
    context: DocumentSentContext,
  ): void {
    this.events.publish(
      'dunning_notice.sent',
      {
        noticeId: notice.id,
        noticeNumber: notice.number,
        invoiceId: notice.invoiceId,
        level: notice.level,
        ...toDocumentSentPayload(context),
      },
      notice.userId,
    );
  }
}
