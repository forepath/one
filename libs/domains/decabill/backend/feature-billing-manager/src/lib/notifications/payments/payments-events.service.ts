import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { InvoiceEntity } from '../../entities/invoice.entity';
import { toInvoicePayload } from '../invoices/invoices-event-payloads';

import type { PaymentsEventType } from './payments-events.types';

@Injectable()
export class PaymentsEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: PaymentsEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }

  publishPayment(
    type: 'payment.initiated' | 'payment.succeeded' | 'payment.failed' | 'payment.refunded',
    invoice: InvoiceEntity,
    context: Record<string, unknown> = {},
  ): void {
    this.events.publish(type, { ...toInvoicePayload(invoice), ...context }, invoice.userId);
  }
}
