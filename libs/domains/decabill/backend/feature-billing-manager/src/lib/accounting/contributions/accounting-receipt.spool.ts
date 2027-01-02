import {
  endWhenMissing,
  readSpoolId,
  readSpoolText,
  type SpooledJob,
  type SpoolKindHandler,
  type SpoolRunResult,
  toSpoolFileName,
} from '@decabill/output-api';
import { TENANTS, type TenantsApi } from '@decabill/platform-api';
import { Inject, Injectable } from '@nestjs/common';

import { AccountingAdminService } from '../services/accounting-admin.service';
import { AccountingConfigService } from '../services/accounting-config.service';
import { resolveAccountingScope } from '../utils/accounting-scope.util';
import { assertAccountingForSpool } from '../utils/accounting-spool.utils';

/** Hands out the receipt of a booking. */
@Injectable()
export class AccountingReceiptSpool implements SpoolKindHandler<Buffer> {
  constructor(
    private readonly config: AccountingConfigService,
    @Inject(TENANTS) private readonly tenants: TenantsApi,
    private readonly accounting: AccountingAdminService,
  ) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    assertAccountingForSpool(this.config);

    const scope = resolveAccountingScope(this.tenants, readSpoolText(job, 'viewTenantId'));
    const { buffer, fileName } = await endWhenMissing(
      this.accounting.downloadReceipt(readSpoolId(job, 'storedFileId'), scope),
    );

    return {
      output: {
        content: buffer,
        fileName: toSpoolFileName(fileName, 'receipt'),
        contentType: 'application/octet-stream',
      },
    };
  }
}
