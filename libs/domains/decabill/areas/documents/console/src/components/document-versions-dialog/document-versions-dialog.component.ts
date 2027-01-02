import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import type { DocumentLanguage } from '@decabill/documents-api';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import {
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { documentLanguagesLabel } from '../../labels/document-authoring.labels';
import { documentLanguageLabel } from '../../labels/document-editor.labels';
import { DocumentVersionRow } from '../../types/document-rows.types';

/** Version history of a template / building block; templates offer the archived specimen PDF per language. */
@Component({
  selector: 'framework-document-versions-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './document-versions-dialog.component.html',
})
export class DocumentVersionsDialogComponent {
  readonly open = model(false);
  readonly title = input('');
  readonly versions = input<readonly DocumentVersionRow[]>([]);
  readonly loading = input(false);
  /** Templates: specimen PDF downloads per language. */
  readonly specimens = input(false);
  readonly specimen = output<{ versionId: string; language: DocumentLanguage }>();

  readonly columns: FpcTableColumn<DocumentVersionRow>[] = [
    {
      id: 'version',
      label: $localize`:@@documents-versions-colVersion:Version`,
      value: (row) => `${row.number} v${row.version}`,
      mono: true,
      required: true,
    },
    {
      id: 'publishedAt',
      label: $localize`:@@documents-versions-colPublished:Published`,
      value: (row) => formatBillingDateTime(row.publishedAt),
    },
    {
      id: 'languages',
      label: $localize`:@@documents-versions-colLanguages:Languages`,
      value: (row) => documentLanguagesLabel(row.languages),
    },
  ];
  readonly specimenColumn: FpcTableColumn<DocumentVersionRow> = {
    id: 'specimen',
    label: $localize`:@@documents-versions-colSpecimen:Specimen`,
  };
  readonly cardTitle = $localize`:@@documents-versions-cardTitle:Published versions`;
  readonly emptyText = $localize`:@@documents-versions-empty:No published versions yet.`;

  allColumns(): FpcTableColumn<DocumentVersionRow>[] {
    return this.specimens() ? [...this.columns, this.specimenColumn] : this.columns;
  }

  specimenLabel(language: DocumentLanguage): string {
    return $localize`:@@documents-versions-downloadSpecimen:Download specimen (${documentLanguageLabel(language)}:language:)`;
  }
}
