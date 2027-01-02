import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminInventoryService,
  type InventoryLabelKind,
  type InventoryLabelLayout,
  SpoolJobFailedError,
  SpoolJobPendingError,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { catchError, from, of, switchMap } from 'rxjs';

import { INVENTORY_LABEL_KIND_LABELS } from '../inventory-labels';

const KINDS: InventoryLabelKind[] = ['article_number', 'ean', 'property'];

/**
 * Prints labels of the selected articles or serial-tracked units as one PDF: article number, EAN and
 * property stickers (company data from the billing issuer). Synchronous export, at most 1000 labels.
 */
@Component({
  selector: 'framework-inventory-label-print-dialog',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-label-print-dialog.component.html',
})
export class InventoryLabelPrintDialogComponent {
  readonly open = model(false);
  readonly articleIds = input<readonly string[]>([]);
  readonly serialUnitIds = input<readonly string[]>([]);
  /** Preselected kinds when the dialog opens. */
  readonly defaultKinds = input<readonly InventoryLabelKind[]>(['article_number']);

  private readonly service = inject(AdminInventoryService);
  private readonly destroyRef = inject(DestroyRef);

  readonly title = $localize`:@@featureInventoryLabels-title:Print labels`;
  readonly kinds = KINDS;
  readonly kindLabels = INVENTORY_LABEL_KIND_LABELS;
  readonly selectedKinds = signal<InventoryLabelKind[]>([]);
  readonly printing = signal(false);
  readonly error = signal<string | null>(null);
  layout: InventoryLabelLayout = 'sheet';
  copies = 1;

  readonly selectionLabel = computed(() => {
    const articles = this.articleIds().length;
    const units = this.serialUnitIds().length;

    return units > 0
      ? $localize`:@@featureInventoryLabels-units:${units}:count: serial numbers selected`
      : $localize`:@@featureInventoryLabels-articles:${articles}:count: articles selected`;
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;

      untracked(() => {
        this.selectedKinds.set([...this.defaultKinds()]);
        this.error.set(null);
        this.copies = 1;
      });
    });
  }

  toggle(kind: InventoryLabelKind): void {
    this.selectedKinds.update((kinds) =>
      kinds.includes(kind)
        ? kinds.filter((entry) => entry !== kind)
        : KINDS.filter((entry) => [...kinds, kind].includes(entry)),
    );
  }

  canPrint(): boolean {
    const copies = Number(this.copies);

    return (
      this.selectedKinds().length > 0 &&
      this.articleIds().length + this.serialUnitIds().length > 0 &&
      Number.isInteger(copies) &&
      copies >= 1 &&
      copies <= 20
    );
  }

  print(): void {
    if (!this.canPrint()) return;

    this.printing.set(true);
    this.error.set(null);
    this.service
      .printLabels({
        kinds: this.selectedKinds(),
        ...(this.articleIds().length > 0 ? { articleIds: [...this.articleIds()] } : {}),
        ...(this.serialUnitIds().length > 0 ? { serialUnitIds: [...this.serialUnitIds()] } : {}),
        copies: Number(this.copies),
        layout: this.layout,
      })
      .pipe(
        catchError((error: unknown) =>
          // Error bodies of blob requests arrive as blobs: read the API message.
          from(labelErrorMessage(error)).pipe(
            switchMap((message) => {
              this.error.set(message);

              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((blob) => {
        this.printing.set(false);

        if (blob) {
          saveFile(blob, `labels-${new Date().toISOString().slice(0, 10)}.pdf`);
          this.open.set(false);
        }
      });
  }
}

async function labelErrorMessage(error: unknown): Promise<string> {
  if (error instanceof HttpErrorResponse && error.error instanceof Blob) {
    try {
      const body = JSON.parse(await error.error.text()) as { message?: string | string[] };

      if (Array.isArray(body.message)) return body.message.join(', ');

      if (body.message) return body.message;
    } catch {
      // Not JSON: fall through.
    }
  }

  // Spool request errors are JSON; failed or still running spool jobs carry their message.
  if (
    error instanceof HttpErrorResponse &&
    error.error &&
    typeof error.error === 'object' &&
    !(error.error instanceof Blob)
  ) {
    const message = (error.error as { message?: string | string[] }).message;

    if (Array.isArray(message)) return message.join(', ');

    if (message) return message;
  }

  if (error instanceof SpoolJobFailedError || error instanceof SpoolJobPendingError) return error.message;

  return $localize`:@@featureInventoryLabels-failed:The labels could not be created.`;
}
