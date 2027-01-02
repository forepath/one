import {
  OUTPUT_API,
  type OutputApi,
  permanentSpoolError,
  readSpoolText,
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

import { ACCOUNTING_EXPORT_KINDS, STATUTORY_ACCOUNTING_EXPORTS } from '../constants/accounting-exports.constants';
import { AccountingExportService } from '../exports/accounting-export.service';
import { AccountingConfigService } from '../services/accounting-config.service';
import { resolveAccountingScope } from '../utils/accounting-scope.util';
import { assertAccountingForSpool } from '../utils/accounting-spool.utils';

/** Exports the books and keeps a signed copy. Whether the tenant may see others is checked again. */
@Injectable()
export class AccountingExportSpool implements SpoolKindHandler<Buffer> {
  constructor(
    private readonly config: AccountingConfigService,
    @Inject(TENANTS) private readonly tenants: TenantsApi,
    private readonly exports: AccountingExportService,
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
  ) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    assertAccountingForSpool(this.config);

    const kind = readSpoolText(job, 'exportKind', ACCOUNTING_EXPORT_KINDS);
    const from = readSpoolText(job, 'from');
    const to = readSpoolText(job, 'to');

    if (!kind || !from || !to) throw permanentSpoolError('Invalid download job input');

    const { tenantFilter } = resolveAccountingScope(this.tenants, readSpoolText(job, 'viewTenantId'));

    if (STATUTORY_ACCOUNTING_EXPORTS.includes(kind) && tenantFilter !== null) {
      throw permanentSpoolError('Statutory exports cover all tenants');
    }

    const { content, fileName, contentType } = await this.exports.export(kind, from, to, tenantFilter);
    const output = { content, fileName: toSpoolFileName(fileName, 'export'), contentType };
    const owner = tenantFilter ?? getTenantIdOrDefault();
    const archived = await this.output.archiveExport(FileStorageScope.accountingExports, owner, output);

    return { output, payload: toArchivePayload(archived) };
  }
}
