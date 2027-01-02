import { OUTPUT_API, type OutputApi, type SpoolJob, SpoolJobKind, SpoolOutputTarget } from '@decabill/output-api';
import { TENANTS, type TenantsApi } from '@decabill/platform-api';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import { STATUTORY_ACCOUNTING_EXPORTS } from '../constants/accounting-exports.constants';
import type { AccountingExportQueryDto } from '../dto/accounting.dto';
import { assertGlobalAccounting, resolveAccountingScope } from '../utils/accounting-scope.util';

import { AccountingBankImportService } from './accounting-bank-import.service';
import { AccountingVatReturnService } from './accounting-vat-return.service';

/** Creates jobs that export and hand out files of accounting. Everything is checked again when the job runs. */
@Injectable()
export class AccountingPrintsService {
  constructor(
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
    @Inject(TENANTS) private readonly tenants: TenantsApi,
    private readonly vatReturns: AccountingVatReturnService,
    private readonly imports: AccountingBankImportService,
  ) {}

  async printExport(
    { kind, from, to, viewTenantId }: AccountingExportQueryDto,
    adminUserId?: string,
  ): Promise<SpoolJob> {
    const { tenantFilter } = resolveAccountingScope(this.tenants, viewTenantId);

    if (STATUTORY_ACCOUNTING_EXPORTS.includes(kind) && tenantFilter !== null) {
      throw new BadRequestException('Statutory exports cover all tenants; use viewTenantId=all');
    }

    if (from > to) throw new BadRequestException('Invalid date range');

    return await this.output.createJob({
      kind: SpoolJobKind.ACCOUNTING_EXPORT,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: `Accounting export ${kind} ${from} to ${to} (${tenantFilter ?? 'all tenants'})`,
      payload: { exportKind: kind, from, to, viewTenantId: viewTenantId ?? null },
      createdByUserId: adminUserId ?? null,
    });
  }

  async printVatReturn(vatReturnId: string, adminUserId?: string): Promise<SpoolJob> {
    assertGlobalAccounting(this.tenants);

    const { definitionKey, periodStart, periodEnd } = await this.vatReturns.get(vatReturnId);

    return await this.output.createJob({
      kind: SpoolJobKind.ACCOUNTING_VAT_RETURN,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: `VAT return ${definitionKey} ${periodStart} to ${periodEnd}`,
      payload: { vatReturnId },
      createdByUserId: adminUserId ?? null,
    });
  }

  async printReceipt(storedFileId: string, viewTenantId: string | undefined, adminUserId?: string): Promise<SpoolJob> {
    // Refuses other tenants right away
    resolveAccountingScope(this.tenants, viewTenantId);

    return await this.output.createJob({
      kind: SpoolJobKind.ACCOUNTING_RECEIPT,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: 'Booking receipt',
      payload: { storedFileId, viewTenantId: viewTenantId ?? null },
      createdByUserId: adminUserId ?? null,
    });
  }

  async printImportFile(importId: string, adminUserId?: string): Promise<SpoolJob> {
    const { requestTenantId, global } = resolveAccountingScope(this.tenants);
    const { fileName } = await this.imports.getImport(importId, { tenantId: requestTenantId, global });

    return await this.output.createJob({
      kind: SpoolJobKind.ACCOUNTING_IMPORT_FILE,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: `Statement file ${fileName ?? importId}`,
      payload: { importId },
      createdByUserId: adminUserId ?? null,
    });
  }
}
