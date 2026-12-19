import { Injectable, Optional } from '@nestjs/common';

import { billingPdfHandlebars } from '../../i18n/billing-messages';
import {
  BillingDocumentBrandingConfigService,
  DEFAULT_DOCUMENT_BRANDING,
} from '../../services/billing-document-branding-config.service';
import { loadEffortReportPdfTemplate } from '../../templates/effort-report-pdf-template.loader';

import type { ProjectEffortReportViewModel } from './project-effort-report-pdf-view.model';

@Injectable()
export class ProjectEffortReportPdfTemplateService {
  private readonly compiledTemplate = billingPdfHandlebars.compile(loadEffortReportPdfTemplate());

  constructor(@Optional() private readonly brandingConfig?: BillingDocumentBrandingConfigService) {}

  buildHtml(viewModel: ProjectEffortReportViewModel): string {
    return this.compiledTemplate({ ...this.buildViewModel(viewModel), lang: viewModel.lang ?? 'en' });
  }

  /** Adds the document branding (resolved in the current tenant context) unless the input already carries one. */
  buildViewModel(input: ProjectEffortReportViewModel): ProjectEffortReportViewModel {
    return input.branding
      ? input
      : { ...input, branding: this.brandingConfig?.getBranding() ?? DEFAULT_DOCUMENT_BRANDING };
  }
}
