import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { FpcPageHeaderComponent } from '@forepath/shared/frontend/ui-components';
import { map } from 'rxjs';

import { AdminDocumentBlocksListComponent } from '../../components/admin-document-blocks-list/admin-document-blocks-list.component';
import { AdminDocumentTemplatesListComponent } from '../../components/admin-document-templates-list/admin-document-templates-list.component';
import { AdminDocumentsListComponent } from '../../components/admin-documents-list/admin-documents-list.component';
import { ADMIN_DOCUMENTS_SECTION_KEY } from '../../constants/admin-documents-routing.constants';
import { AdminDocumentsSection } from '../../types/document-pages.types';

const SECTIONS: readonly AdminDocumentsSection[] = ['documents', 'templates', 'building-blocks'];

/**
 * Administration, Documents: one list page per sidebar item (`/administration/documents`, `…/templates`,
 * `…/building-blocks`); the route data says which list.
 */
@Component({
  selector: 'framework-admin-documents-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FpcPageHeaderComponent,
    AdminDocumentBlocksListComponent,
    AdminDocumentTemplatesListComponent,
    AdminDocumentsListComponent,
  ],
  templateUrl: './admin-documents-page.component.html',
})
export class AdminDocumentsPageComponent {
  private readonly route = inject(ActivatedRoute);

  readonly titles: Record<AdminDocumentsSection, string> = {
    documents: $localize`:@@documents-page-title:Documents`,
    templates: $localize`:@@documents-page-tabTemplates:Templates`,
    'building-blocks': $localize`:@@documents-page-tabBlocks:Building blocks`,
  };

  private readonly sectionData = toSignal(this.route.data.pipe(map((data) => data[ADMIN_DOCUMENTS_SECTION_KEY])), {
    initialValue: this.route.snapshot?.data?.[ADMIN_DOCUMENTS_SECTION_KEY],
  });
  readonly section = computed<AdminDocumentsSection>(() => {
    const section = this.sectionData();

    return (SECTIONS as readonly string[]).includes(section ?? '') ? (section as AdminDocumentsSection) : 'documents';
  });
  readonly pageTitle = computed(() => this.titles[this.section()]);
}
