import { permanentSpoolError } from '@decabill/output-api';

import type { AccountingConfigService } from '../services/accounting-config.service';

/** Somebody may have switched accounting off since the job was created. */
export function assertAccountingForSpool(config: AccountingConfigService): void {
  if (!config.isEnabled()) throw permanentSpoolError('Accounting is not enabled');
}
