import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { Injectable } from '@nestjs/common';

import type { InvoiceEntity } from '../../entities/invoice.entity';
import { InvoicePdfHtmlRendererService } from '../../services/invoice-pdf-html-renderer.service';
import { StoredFileRegistryService } from '../../services/stored-file-registry.service';
import { buildProjectEffortReportStorageKey } from '../../utils/project-effort-report-storage.util';

import { ProjectEffortReportPdfTemplateService } from './project-effort-report-pdf-template.service';
import type { ProjectEffortReportViewModel } from './project-effort-report-pdf-view.model';

@Injectable()
export class ProjectEffortReportPdfService {
  constructor(
    private readonly templateService: ProjectEffortReportPdfTemplateService,
    private readonly htmlRenderer: InvoicePdfHtmlRendererService,
    private readonly fileStorage: FileStorageService,
    private readonly storedFileRegistry: StoredFileRegistryService,
  ) {}

  async renderPdf(viewModel: ProjectEffortReportViewModel): Promise<Uint8Array> {
    const html = this.templateService.buildHtml(viewModel);

    return await this.htmlRenderer.renderHtmlToPdf(html);
  }

  async generateAndStore(invoice: InvoiceEntity, viewModel: ProjectEffortReportViewModel): Promise<string> {
    const storageKey = buildProjectEffortReportStorageKey(invoice);
    const stampedViewModel = { ...viewModel };

    if (this.storedFileRegistry.isSigningEnabled()) {
      const reserved = await this.storedFileRegistry.reserve(
        getTenantIdOrDefault(),
        FileStorageScope.customerEffortReports,
        storageKey,
      );

      stampedViewModel.authenticityShortSha = reserved.shas.short;
    }

    const pdfBytes = await this.renderPdf(stampedViewModel);
    const content = Buffer.from(pdfBytes);

    await this.fileStorage.writeCustomerEffortReportFile(storageKey, content);
    await this.storedFileRegistry.registerFromBuffer({
      tenantId: getTenantIdOrDefault(),
      scope: FileStorageScope.customerEffortReports,
      storageKey,
      content,
    });

    return storageKey;
  }

  async readPdf(storageKey: string): Promise<Buffer> {
    return await this.fileStorage.readCustomerEffortReportFile(storageKey);
  }
}
