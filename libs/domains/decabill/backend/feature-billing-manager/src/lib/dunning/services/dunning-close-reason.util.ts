import { InvoiceStatus } from '../../constants/invoice-status.constants';
import { DunningCloseReason } from '../constants/dunning.constants';

export function closeReasonFor(status: InvoiceStatus): DunningCloseReason {
  switch (status) {
    case InvoiceStatus.PAID:
      return DunningCloseReason.PAID;
    case InvoiceStatus.WRITTEN_OFF:
      return DunningCloseReason.WRITTEN_OFF;
    case InvoiceStatus.VOID:
      return DunningCloseReason.VOIDED;
    default:
      return DunningCloseReason.SETTLED;
  }
}
