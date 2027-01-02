import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { DocumentSigningField } from '@decabill/documents-api';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { FpcAlertComponent, FpcSpinnerComponent } from '@forepath/shared/frontend/ui-components';

import { documentFieldTypeIcon, documentFieldTypeLabel } from '../../labels/document-signing.labels';
import type { SigningFieldValues } from '../../types/signing-fields.types';
import { isSigningFieldMissing } from '../../utils/signing-fields.utils';
import { PdfPageViewerComponent } from '../pdf-page-viewer/pdf-page-viewer.component';

/** Widest rendering of the content PDF (CSS pixels). */
const MAX_VIEWER_WIDTH = 900;
const MIN_VIEWER_WIDTH = 280;

/** The PDF of a document that is being signed: own fields can be clicked, those of others are read-only. */
@Component({
  selector: 'framework-signing-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcAlertComponent, FpcSpinnerComponent, PdfPageViewerComponent],
  templateUrl: './signing-viewer.component.html',
  styleUrl: './signing-viewer.component.scss',
})
export class SigningViewerComponent {
  /** `null` while it is loading. */
  readonly content = input.required<ArrayBuffer | null>();
  readonly contentError = input(false);
  readonly fields = input.required<readonly DocumentSigningField[]>();
  readonly values = input.required<SigningFieldValues>();
  /** Names of the parties by role. */
  readonly roleNames = input.required<ReadonlyMap<string, string>>();
  readonly canSign = input(false);
  readonly fieldActivated = output<DocumentSigningField>();

  private readonly viewerHost = viewChild<ElementRef<HTMLElement>>('viewerHost');

  readonly viewerWidth = signal(720);
  readonly todayLabel = formatBillingDate(new Date());
  readonly fieldTypeLabel = documentFieldTypeLabel;
  readonly fieldTypeIcon = documentFieldTypeIcon;
  readonly requiredMark = $localize`:@@documents-signing-required:required`;

  constructor() {
    // The PDF follows the width of its column (phones included).
    effect((onCleanup) => {
      const host = this.viewerHost()?.nativeElement;

      if (!host || typeof ResizeObserver === 'undefined') return;

      const observer = new ResizeObserver(([entry]) => {
        const width = Math.floor(entry?.contentRect.width ?? 0);

        if (width > 0) {
          const next = Math.max(MIN_VIEWER_WIDTH, Math.min(MAX_VIEWER_WIDTH, width));

          if (Math.abs(next - this.viewerWidth()) >= 8) this.viewerWidth.set(next);
        }
      });

      observer.observe(host);
      onCleanup(() => observer.disconnect());
    });
  }

  fieldsOnPage(page: number): Array<{ field: DocumentSigningField; area: DocumentSigningField['areas'][number] }> {
    return this.fields().flatMap((field) =>
      field.areas.filter((area) => area.page === page).map((area) => ({ field, area })),
    );
  }

  isMissing(field: DocumentSigningField): boolean {
    return field.own && isSigningFieldMissing(field, this.values());
  }

  /** What an own field shows (value preview), or null for the type label. */
  ownFieldText(field: DocumentSigningField): string | null {
    switch (field.type) {
      case 'date':
        return this.todayLabel;
      case 'location':
        return this.values().text[field.key]?.trim() || this.values().location.trim() || null;
      case 'checkbox':
        return null;
      default:
        return this.values().text[field.key]?.trim() || null;
    }
  }

  ownFieldImage(field: DocumentSigningField): string | null {
    if (field.type === 'signature') return this.values().signatureImage;

    if (field.type === 'initials') return this.values().initialsImage;

    return null;
  }

  /** Read-only value of another party's (or an already signed) field. */
  otherFieldText(field: DocumentSigningField): string {
    if (field.type === 'checkbox') return field.value === 'true' ? '\u2713' : '';

    if (field.value) return field.value;

    return this.roleNames().get(field.roleKey) ?? field.roleKey;
  }

  otherFieldLabel(field: DocumentSigningField): string {
    const owner = this.roleNames().get(field.roleKey) ?? field.roleKey;

    return $localize`:@@documents-signing-otherFieldAria:${this.fieldTypeLabel(field.type)}:type: of ${owner}:owner:`;
  }

  ownFieldAriaLabel(field: DocumentSigningField): string {
    const state = this.isMissing(field) ? this.requiredMark : $localize`:@@documents-signing-fieldFilled:filled`;

    return `${this.fieldTypeLabel(field.type)} (${state})`;
  }
}
