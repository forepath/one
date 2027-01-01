import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import type { DocumentLanguage } from '@forepath/decabill/frontend/data-access-billing-console';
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

import { documentLanguageLabel } from '../../editor/document-editor.model';
import { documentLanguagesLabel } from '../document-authoring.util';

/** A published version as listed (templates and building blocks). */
export interface DocumentVersionRow {
  id: string;
  number: string;
  version: number;
  languages: DocumentLanguage[];
  publishedAt: string;
}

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
      label: $localize`:@@featureDocumentsVersions-colVersion:Version`,
      value: (row) => `${row.number} v${row.version}`,
      mono: true,
      required: true,
    },
    {
      id: 'publishedAt',
      label: $localize`:@@featureDocumentsVersions-colPublished:Published`,
      value: (row) => formatBillingDateTime(row.publishedAt),
    },
    {
      id: 'languages',
      label: $localize`:@@featureDocumentsVersions-colLanguages:Languages`,
      value: (row) => documentLanguagesLabel(row.languages),
    },
  ];
  readonly specimenColumn: FpcTableColumn<DocumentVersionRow> = {
    id: 'specimen',
    label: $localize`:@@featureDocumentsVersions-colSpecimen:Specimen`,
  };
  readonly cardTitle = $localize`:@@featureDocumentsVersions-cardTitle:Published versions`;
  readonly emptyText = $localize`:@@featureDocumentsVersions-empty:No published versions yet.`;

  allColumns(): FpcTableColumn<DocumentVersionRow>[] {
    return this.specimens() ? [...this.columns, this.specimenColumn] : this.columns;
  }

  specimenLabel(language: DocumentLanguage): string {
    return $localize`:@@featureDocumentsVersions-downloadSpecimen:Download specimen (${documentLanguageLabel(language)}:language:)`;
  }
}
