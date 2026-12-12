import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  type BarcodeGeometry,
  code128Geometry,
  gtinBarcodeGeometry,
  isCode128Encodable,
  isValidGtin,
} from '@forepath/shared/shared/util-barcode';

/**
 * Renders an EAN / UPC (`kind="gtin"`) or Code 128 (`kind="code128"`, internal article numbers) barcode as inline
 * SVG bars (no innerHTML). Nothing is drawn for values the symbology cannot encode.
 */
@Component({
  selector: 'framework-inventory-barcode',
  host: { '[class.inventory-barcode--bordered]': 'bordered()' },
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-barcode.component.html',
  styleUrl: './inventory-barcode.component.scss',
})
export class InventoryBarcodeComponent {
  readonly value = input<string | null | undefined>(null);
  readonly kind = input<'gtin' | 'code128'>('code128');
  readonly moduleWidth = input(2);
  readonly height = input(56);
  readonly label = input<string | null>(null);
  /** Framed (white card with border); off inside other frames such as the property sticker preview. */
  readonly bordered = input(true);

  readonly textHeight = computed(() => 18);

  readonly geometry = computed((): BarcodeGeometry | null => {
    const value = this.value()?.trim();

    if (!value) return null;

    if (this.kind() === 'gtin') {
      return isValidGtin(value) ? gtinBarcodeGeometry(value) : null;
    }

    return isCode128Encodable(value) ? code128Geometry(value) : null;
  });

  readonly ariaLabel = computed(() => this.label() ?? `${this.kind() === 'gtin' ? 'EAN' : 'Code 128'} ${this.value()}`);
}
