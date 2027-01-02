import { DEFAULT_DOCUMENT_BRANDING, DOCUMENT_BRANDING, type DocumentBrandingApi } from '@decabill/platform-api';
import { Inject, Injectable, Optional } from '@nestjs/common';

import { billingPdfHandlebars } from '../../i18n/billing-messages';
import { loadEffortReportPdfTemplate } from '../../templates/effort-report-pdf-template.loader';

import type { ProjectEffortReportViewModel } from './project-effort-report-pdf-view.model';

@Injectable()
export class ProjectEffortReportPdfTemplateService {
  private readonly compiledTemplate = billingPdfHandlebars.compile(loadEffortReportPdfTemplate());

  constructor(@Optional() @Inject(DOCUMENT_BRANDING) private readonly brandingConfig?: DocumentBrandingApi) {}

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
