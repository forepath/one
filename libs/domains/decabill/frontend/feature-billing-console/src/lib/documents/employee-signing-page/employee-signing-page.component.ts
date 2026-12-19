import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { DocumentSigningTarget } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcButtonComponent, FpcPageHeaderComponent } from '@forepath/shared/frontend/ui-components';
import { map } from 'rxjs';

import { DocumentSigningComponent } from '../document-signing/document-signing.component';

/** "My signatures": an employee signs their own party of a document (`/administration/documents/:id/sign`). */
@Component({
  selector: 'framework-employee-signing-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DocumentSigningComponent, FpcButtonComponent, FpcPageHeaderComponent],
  templateUrl: './employee-signing-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class EmployeeSigningPageComponent {
  private readonly route = inject(ActivatedRoute);

  private readonly documentId = toSignal(this.route.paramMap.pipe(map((params) => params.get('id'))), {
    initialValue: this.route.snapshot.paramMap.get('id'),
  });

  readonly target = computed<DocumentSigningTarget | null>(() => {
    const id = this.documentId();

    return id ? { kind: 'employee', documentId: id } : null;
  });

  readonly signing = viewChild(DocumentSigningComponent);
  /** Title of the loaded document (shown in the page header instead of the generic title). */
  readonly documentTitle = signal<string | null>(null);
  readonly downloadLabel = $localize`:@@featureDocumentSigning-downloadContent:Download PDF`;
  readonly pageTitle = $localize`:@@featureDocumentSigning-employeePageTitle:Sign document`;
  readonly backLabel = $localize`:@@featureDocumentSigning-backToDocument:Back to the document`;

  /** Back to the document (the list when the id is missing). */
  readonly backLink = computed(() => {
    const id = this.documentId();

    return id ? ['/administration/documents', id] : ['/administration/documents'];
  });
}
