import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type {
  AdminDocumentField,
  AdminDocumentParty,
  DocumentRoleDefinition,
} from '@forepath/decabill/frontend/data-access-billing-console';

import { documentFieldTypeLabel, documentRoleColor } from '../../../editor/document-editor.model';
import { PdfPageViewerComponent } from '../../../shared/pdf-page-viewer/pdf-page-viewer.component';

interface FieldBox {
  key: string;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  filled: boolean;
  label: string;
}

/** The frozen content PDF of a sent document with its fields (colour per role, filled ones solid). */
@Component({
  selector: 'framework-document-content-viewer',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PdfPageViewerComponent],
  templateUrl: './document-content-viewer.component.html',
  styleUrl: './document-content-viewer.component.scss',
})
export class DocumentContentViewerComponent {
  readonly pdf = input<ArrayBuffer | null>(null);
  readonly fields = input<readonly AdminDocumentField[]>([]);
  readonly roles = input<readonly DocumentRoleDefinition[]>([]);
  readonly parties = input<readonly AdminDocumentParty[]>([]);
  readonly pageWidth = input(720);

  readonly boxes = computed<FieldBox[]>(() =>
    this.fields().flatMap((field) => {
      const role = this.roles().find((entry) => entry.key === field.roleKey);
      const signer = this.parties().find((party) => party.roleKey === field.roleKey && party.status !== 'replaced');
      const who = signer ? signer.name || signer.email : (role?.label ?? field.roleKey);
      const label = `${documentFieldTypeLabel(field.type)} (${who})`;

      return field.areas.map((area, index) => ({
        key: `${field.id}_${index}`,
        ...area,
        color: documentRoleColor(field.roleKey, this.roles()),
        filled: field.filled,
        label,
      }));
    }),
  );

  boxesOn(page: number): FieldBox[] {
    return this.boxes().filter((box) => box.page === page);
  }
}
