import { ChangeDetectionStrategy, Component, HostListener, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { DocumentFieldType, PdfFieldDefinition } from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
} from '@forepath/shared/frontend/ui-components';

import { PdfPageViewerComponent, type PdfPageSize } from '../../shared/pdf-page-viewer/pdf-page-viewer.component';
import {
  DOCUMENT_FIELD_TYPE_VALUES,
  documentFieldTypeLabel,
  documentRoleColor,
  newEditorId,
} from '../document-editor.model';
import type { DocumentEditorRoleOption } from '../document-text-editor/document-text-editor.component';

/** Default size of a field placed by a click (fractions of the page width / height). */
export const PDF_FIELD_DEFAULT_SIZE: Record<DocumentFieldType, { w: number; h: number }> = {
  signature: { w: 0.3, h: 0.06 },
  initials: { w: 0.1, h: 0.045 },
  date: { w: 0.2, h: 0.03 },
  location: { w: 0.25, h: 0.03 },
  name: { w: 0.3, h: 0.03 },
  text: { w: 0.3, h: 0.03 },
  checkbox: { w: 0.03, h: 0.021 },
};

/** Smallest field (fractions of the page). */
const MIN_SIZE = 0.015;

type DragMode = 'draw' | 'move' | 'resize';

interface DragState {
  mode: DragMode;
  page: number;
  /** Page layer box (client pixels). */
  box: { left: number; top: number; width: number; height: number };
  startX: number;
  startY: number;
  fieldId?: string;
  origin?: PdfFieldDefinition;
  moved: boolean;
}

function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value * 10000) / 10000;
}

let nextPdfFieldsId = 0;

/**
 * Field placement on the pages of an uploaded PDF: pick type, role and required in the palette, then draw a box on a
 * page (or click for the default size); boxes move by dragging, resize by the corner handle, and are removed with
 * the delete button or the Delete key. Coordinates are normalized (0..1, origin top left), colours follow the role.
 */
@Component({
  selector: 'framework-document-pdf-fields-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, FpcFormCheckComponent, FpcFormControlComponent, FpcFormFieldComponent, PdfPageViewerComponent],
  templateUrl: './pdf-fields-editor.component.html',
  styleUrl: './pdf-fields-editor.component.scss',
})
export class DocumentPdfFieldsEditorComponent {
  readonly data = input<ArrayBuffer | null>(null);
  readonly fields = input<readonly PdfFieldDefinition[]>([]);
  readonly roles = input<readonly DocumentEditorRoleOption[]>([]);
  readonly disabled = input(false);
  readonly pageWidth = input(640);
  readonly fieldsChange = output<PdfFieldDefinition[]>();

  readonly idPrefix = `docPdfFields${nextPdfFieldsId++}`;
  readonly fieldTypes = DOCUMENT_FIELD_TYPE_VALUES.map((type) => ({ id: type, label: documentFieldTypeLabel(type) }));
  readonly type = signal<DocumentFieldType>('signature');
  readonly role = signal('');
  readonly required = signal(true);
  readonly selectedId = signal<string | null>(null);
  readonly draft = signal<{ page: number; x: number; y: number; w: number; h: number } | null>(null);
  readonly activeRole = computed(() => {
    const roles = this.roles();

    return roles.find((role) => role.key === this.role())?.key ?? roles[0]?.key ?? '';
  });

  readonly removeLabel = $localize`:@@featureDocumentsEditor-removeField:Remove field`;
  readonly noRolesText = $localize`:@@featureDocumentsEditor-fieldNeedsRole:Add a role first to place fields.`;

  private drag: DragState | null = null;
  /** Fields while dragging (committed on pointer up). */
  private readonly live = signal<readonly PdfFieldDefinition[] | null>(null);
  readonly shownFields = computed(() => this.live() ?? this.fields());

  fieldsOnPage(page: number): PdfFieldDefinition[] {
    return this.shownFields().filter((field) => field.page === page);
  }

  colorOf(role: string): string {
    return documentRoleColor(role, this.roles());
  }

  labelOf(field: PdfFieldDefinition): string {
    const role = this.roles().find((entry) => entry.key === field.role)?.label ?? field.role;

    return `${documentFieldTypeLabel(field.type)} (${role})`;
  }

  startDraw(event: PointerEvent, page: PdfPageSize): void {
    if (this.disabled() || !this.activeRole() || event.button !== 0) return;

    const layer = event.currentTarget as HTMLElement;

    this.selectedId.set(null);
    this.drag = this.dragState('draw', page.page, layer, event);
    this.draft.set({ page: page.page, ...this.point(event), w: 0, h: 0 });
    event.preventDefault();
  }

  startMove(event: PointerEvent, field: PdfFieldDefinition, mode: 'move' | 'resize'): void {
    event.stopPropagation();
    this.selectedId.set(field.id);

    if (this.disabled() || event.button !== 0) return;

    const layer = (event.currentTarget as HTMLElement).closest('.pdf-fields-layer') as HTMLElement | null;

    if (!layer) return;

    this.drag = { ...this.dragState(mode, field.page, layer, event), fieldId: field.id, origin: field };
    event.preventDefault();
  }

  @HostListener('window:pointermove', ['$event'])
  onPointerMove(event: PointerEvent): void {
    const drag = this.drag;

    if (!drag) return;

    const dx = (event.clientX - drag.startX) / drag.box.width;
    const dy = (event.clientY - drag.startY) / drag.box.height;

    drag.moved ||= Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY) > 3;

    if (drag.mode === 'draw') {
      const x0 = (drag.startX - drag.box.left) / drag.box.width;
      const y0 = (drag.startY - drag.box.top) / drag.box.height;
      const x1 = clamp(x0 + dx);
      const y1 = clamp(y0 + dy);

      this.draft.set({
        page: drag.page,
        x: Math.min(x0, x1),
        y: Math.min(y0, y1),
        w: Math.abs(x1 - x0),
        h: Math.abs(y1 - y0),
      });

      return;
    }

    const origin = drag.origin;

    if (!origin) return;

    const next =
      drag.mode === 'move'
        ? {
            ...origin,
            x: round(clamp(origin.x + dx, 0, 1 - origin.w)),
            y: round(clamp(origin.y + dy, 0, 1 - origin.h)),
          }
        : {
            ...origin,
            w: round(clamp(origin.w + dx, MIN_SIZE, 1 - origin.x)),
            h: round(clamp(origin.h + dy, MIN_SIZE, 1 - origin.y)),
          };

    this.live.set(this.fields().map((field) => (field.id === origin.id ? next : field)));
  }

  @HostListener('window:pointerup')
  onPointerUp(): void {
    const drag = this.drag;

    this.drag = null;

    if (!drag) return;

    if (drag.mode === 'draw') {
      const draft = this.draft();

      this.draft.set(null);

      if (draft) this.addField(draft, drag.moved);

      return;
    }

    const live = this.live();

    this.live.set(null);

    if (live && drag.moved) this.fieldsChange.emit([...live]);
  }

  remove(id: string): void {
    this.fieldsChange.emit(this.fields().filter((field) => field.id !== id));
    this.selectedId.set(null);
  }

  onFieldKeydown(event: KeyboardEvent, field: PdfFieldDefinition): void {
    if (this.disabled()) return;

    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      this.remove(field.id);
    }
  }

  /** Adds a field from a drawn box (or the default size at the click point). */
  addField(box: { page: number; x: number; y: number; w: number; h: number }, drawn = true): void {
    const type = this.type();
    const role = this.activeRole();

    if (!role) return;

    const size = PDF_FIELD_DEFAULT_SIZE[type];
    const useDrawn = drawn && box.w >= MIN_SIZE && box.h >= MIN_SIZE;
    const w = useDrawn ? box.w : size.w;
    const h = useDrawn ? box.h : size.h;
    const field: PdfFieldDefinition = {
      id: newEditorId('f'),
      type,
      role,
      required: this.required(),
      page: box.page,
      x: round(clamp(box.x, 0, 1 - w)),
      y: round(clamp(box.y, 0, 1 - h)),
      w: round(w),
      h: round(h),
    };

    this.fieldsChange.emit([...this.fields(), field]);
    this.selectedId.set(field.id);
  }

  private dragState(mode: DragMode, page: number, layer: HTMLElement, event: PointerEvent): DragState {
    const rect = layer.getBoundingClientRect();

    return {
      mode,
      page,
      box: { left: rect.left, top: rect.top, width: rect.width || 1, height: rect.height || 1 },
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
  }

  private point(event: PointerEvent): { x: number; y: number } {
    const box = this.drag?.box;

    if (!box) return { x: 0, y: 0 };

    return { x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) };
  }
}
