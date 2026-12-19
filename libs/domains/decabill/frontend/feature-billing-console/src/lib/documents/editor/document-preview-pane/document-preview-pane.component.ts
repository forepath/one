import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcPanelComponent,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';

import { PdfPageViewerComponent } from '../../shared/pdf-page-viewer/pdf-page-viewer.component';

/** Live PDF preview of a document / template draft (the page loads it; refresh on demand). */
@Component({
  selector: 'framework-document-preview-pane',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcPanelComponent,
    FpcSpinnerComponent,
    PdfPageViewerComponent,
  ],
  templateUrl: './document-preview-pane.component.html',
  styleUrl: './document-preview-pane.component.scss',
})
export class DocumentPreviewPaneComponent {
  readonly pdf = input<ArrayBuffer | null>(null);
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  /** The draft changed since the shown preview. */
  readonly stale = input(false);
  readonly pageWidth = input(520);
  readonly refresh = output<void>();

  readonly title = $localize`:@@featureDocumentsEditor-preview:Preview`;
  readonly refreshLabel = $localize`:@@featureDocumentsEditor-refreshPreview:Refresh preview`;
  readonly emptyText = $localize`:@@featureDocumentsEditor-noPreview:No preview yet.`;
}
