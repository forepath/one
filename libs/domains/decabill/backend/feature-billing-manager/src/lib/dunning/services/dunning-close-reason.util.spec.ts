import { InvoiceStatus } from '../../constants/invoice-status.constants';
import { DunningCloseReason } from '../constants/dunning.constants';

import { closeReasonFor } from './dunning-close-reason.util';

describe('closeReasonFor', () => {
  it.each([
    [InvoiceStatus.PAID, DunningCloseReason.PAID],
    [InvoiceStatus.WRITTEN_OFF, DunningCloseReason.WRITTEN_OFF],
    [InvoiceStatus.VOID, DunningCloseReason.VOIDED],
    [InvoiceStatus.CREDITED, DunningCloseReason.SETTLED],
  ])('%s closes the case as %s', (status, reason) => {
    expect(closeReasonFor(status)).toBe(reason);
  });
});
