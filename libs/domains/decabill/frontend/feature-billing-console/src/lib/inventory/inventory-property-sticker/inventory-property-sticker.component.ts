import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AdminInventoryService,
  type InventoryLabelOwner,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { catchError, of, shareReplay } from 'rxjs';

import { InventoryBarcodeComponent } from '../inventory-barcode/inventory-barcode.component';

/** Owner data is the same for every sticker: one request per page load. */
let owner$: ReturnType<AdminInventoryService['getLabelOwner']> | null = null;

/**
 * Preview of the printed property sticker (70 x 37 mm): "Property of" the billing issuer, the barcode of the unit's
 * serial number (or the article number) and the contact line. Mirrors `inventory-labels.template.html`.
 */
@Component({
  selector: 'framework-inventory-property-sticker',
  standalone: true,
  imports: [InventoryBarcodeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-property-sticker.component.html',
  styleUrl: './inventory-property-sticker.component.scss',
})
export class InventoryPropertyStickerComponent {
  readonly articleName = input.required<string>();
  readonly articleNumber = input.required<string>();
  /** Serial-tracked units print their serial number instead of the article number. */
  readonly serialNumber = input<string | null>(null);

  private readonly service = inject(AdminInventoryService);

  readonly notConfigured = $localize`:@@featureInventorySticker-noOwner:Company name not configured`;
  readonly owner = toSignal(
    (owner$ ??= this.service.getLabelOwner().pipe(
      catchError(() => of({ name: null, address: null, contact: null } satisfies InventoryLabelOwner)),
      shareReplay({ bufferSize: 1, refCount: false }),
    )),
    { initialValue: null },
  );
}
