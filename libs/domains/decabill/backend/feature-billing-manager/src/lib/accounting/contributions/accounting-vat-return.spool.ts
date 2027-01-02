import {
  endWhenMissing,
  OUTPUT_API,
  type OutputApi,
  readSpoolId,
  type SpooledJob,
  type SpoolKindHandler,
  type SpoolRunResult,
  toArchivePayload,
  toSpoolFileName,
} from '@decabill/output-api';
import { TENANTS, type TenantsApi } from '@decabill/platform-api';
import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Inject, Injectable } from '@nestjs/common';

import { AccountingConfigService } from '../services/accounting-config.service';
import { AccountingVatReturnService } from '../services/accounting-vat-return.service';
import { assertGlobalAccounting } from '../utils/accounting-scope.util';
import { assertAccountingForSpool } from '../utils/accounting-spool.utils';

/** Exports a VAT return, which covers all tenants, and keeps a signed copy. */
@Injectable()
export class AccountingVatReturnSpool implements SpoolKindHandler<Buffer> {
  constructor(
    private readonly config: AccountingConfigService,
    @Inject(TENANTS) private readonly tenants: TenantsApi,
    private readonly vatReturns: AccountingVatReturnService,
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
  ) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    assertAccountingForSpool(this.config);
    assertGlobalAccounting(this.tenants);

    const file = await endWhenMissing(this.vatReturns.csvFile(readSpoolId(job, 'vatReturnId')));
    const output = {
      content: file.content,
      fileName: toSpoolFileName(file.fileName, 'vat-return.csv'),
      contentType: file.contentType,
    };
    const archived = await this.output.archiveExport(
      FileStorageScope.accountingExports,
      getTenantIdOrDefault(),
      output,
    );

    return { output, payload: toArchivePayload(archived) };
  }
}
