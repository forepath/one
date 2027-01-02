import {
  endWhenMissing,
  readSpoolId,
  type SpooledJob,
  type SpoolKindHandler,
  type SpoolRunResult,
  toSpoolFileName,
} from '@decabill/output-api';
import { TENANTS, type TenantsApi } from '@decabill/platform-api';
import { Inject, Injectable } from '@nestjs/common';

import { AccountingBankImportService } from '../services/accounting-bank-import.service';
import { AccountingConfigService } from '../services/accounting-config.service';
import { resolveAccountingScope } from '../utils/accounting-scope.util';
import { assertAccountingForSpool } from '../utils/accounting-spool.utils';

/** Hands out the statement file of a bank import. */
@Injectable()
export class AccountingImportFileSpool implements SpoolKindHandler<Buffer> {
  constructor(
    private readonly config: AccountingConfigService,
    @Inject(TENANTS) private readonly tenants: TenantsApi,
    private readonly imports: AccountingBankImportService,
  ) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    assertAccountingForSpool(this.config);

    const { requestTenantId, global } = resolveAccountingScope(this.tenants);
    const { buffer, fileName } = await endWhenMissing(
      this.imports.downloadImportFile(readSpoolId(job, 'importId'), { tenantId: requestTenantId, global }),
    );

    return {
      output: {
        content: buffer,
        fileName: toSpoolFileName(fileName, 'statement'),
        contentType: 'application/octet-stream',
      },
    };
  }
}
