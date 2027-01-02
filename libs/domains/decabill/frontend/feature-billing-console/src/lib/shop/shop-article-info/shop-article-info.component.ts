import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import {
  ShopService,
  type ServicePlanArticleMode,
  type ShopArticle,
  type ShopArticleImage,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import { FpcBadgeComponent, FpcSpinnerComponent } from '@forepath/shared/frontend/ui-components';
import { Subscription } from 'rxjs';

import { formatInventoryQuantity, inventoryUnitLabel } from '../../inventory/inventory-labels';
import { loadShopArticleImageDataUrl } from '../shop-article-image';
import {
  getPlanArticleModeDescription,
  getPlanArticleModeLabel,
  getShopStockStatusBadgeTone,
  getShopStockStatusLabel,
} from '../shop-labels';
import { shopAvailableLabel } from '../shop-quantity.util';

/** One fact of the article (manufacturer, EAN, weight, ...): label and value. */
interface ShopArticleFact {
  label: string;
  value: string;
}

/**
 * Presentation of one shop article (catalog detail, cart detail, plan order flow): picture gallery, title, article
 * number, price, stock status, plan article mode, description, highlights, specifications and article facts.
 * Pictures are served as attachments, so they are fetched as blobs and rendered as `data:` URLs (the console CSP
 * allows no `blob:` images). The description is plain text: split into paragraphs, never HTML.
 */
@Component({
  selector: 'framework-shop-article-info',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcBadgeComponent, FpcSpinnerComponent],
  styleUrl: './shop-article-info.component.scss',
  templateUrl: './shop-article-info.component.html',
})
export class ShopArticleInfoComponent {
  private readonly shopService = inject(ShopService);

  readonly article = input.required<ShopArticle>();
  /** Quantity the plan (or cart) includes; shown as a badge. */
  readonly quantity = input<number | null | undefined>(null);
  /** Plan article mode (per period / once / lending) with its explanation. */
  readonly mode = input<ServicePlanArticleMode | null | undefined>(null);

  /** `data:` URL per image id. */
  readonly imageUrls = signal<Record<string, string>>({});
  readonly imageLoading = signal(false);
  readonly activeImageIndex = signal(0);

  readonly activeImage = computed<ShopArticleImage | null>(
    () => this.article().images[this.activeImageIndex()] ?? this.article().images[0] ?? null,
  );
  readonly activeImageUrl = computed(() => {
    const image = this.activeImage();

    return image ? (this.imageUrls()[image.id] ?? null) : null;
  });

  readonly stockLabel = computed(() => getShopStockStatusLabel(this.article().stockStatus));
  readonly stockTone = computed(() => getShopStockStatusBadgeTone(this.article().stockStatus));
  /** "12 pcs available" for articles sold in the shop (plan-only articles show the status alone). */
  readonly availableLabel = computed(() => {
    const article = this.article();

    return article.shopEnabled ? shopAvailableLabel(article, article.unit) : null;
  });
  readonly priceLabel = computed(() => {
    const article = this.article();

    return article.priceNet === null || article.priceNet === undefined
      ? null
      : formatBillingMoney(article.priceNet, article.currency);
  });
  readonly perUnitLabel = computed(
    () => $localize`:@@featureShop-pricePerUnitNet:net per ${inventoryUnitLabel(this.article().unit)}:unit:`,
  );
  readonly quantityLabel = computed(
    () =>
      $localize`:@@featureShop-includedQuantity:Quantity ${formatInventoryQuantity(this.quantity(), this.article().unit)}:quantity:`,
  );
  readonly descriptionParagraphs = computed(() =>
    (this.article().description ?? '')
      .split(/\r?\n\s*\r?\n/)
      .map((paragraph) => paragraph.trim())
      .filter((paragraph) => paragraph.length > 0),
  );
  readonly facts = computed<ShopArticleFact[]>(() => {
    const article = this.article();
    const facts: ShopArticleFact[] = [];

    if (article.manufacturer?.trim()) {
      facts.push({ label: $localize`:@@featureShop-manufacturer:Manufacturer`, value: article.manufacturer.trim() });
    }

    if (article.manufacturerPartNumber?.trim()) {
      facts.push({
        label: $localize`:@@featureShop-manufacturerPartNumber:Manufacturer part number`,
        value: article.manufacturerPartNumber.trim(),
      });
    }

    if (article.ean?.trim()) {
      facts.push({ label: 'EAN', value: article.ean.trim() });
    }

    if (article.weightKg !== null && article.weightKg !== undefined) {
      facts.push({
        label: $localize`:@@featureShop-weight:Weight`,
        value: formatInventoryQuantity(article.weightKg, 'kg'),
      });
    }

    if (article.lengthCm !== null && article.lengthCm !== undefined) {
      facts.push({
        label: $localize`:@@featureShop-length:Length`,
        value: formatInventoryQuantity(article.lengthCm, 'cm'),
      });
    }

    if (article.widthCm !== null && article.widthCm !== undefined) {
      facts.push({
        label: $localize`:@@featureShop-width:Width`,
        value: formatInventoryQuantity(article.widthCm, 'cm'),
      });
    }

    if (article.heightCm !== null && article.heightCm !== undefined) {
      facts.push({
        label: $localize`:@@featureShop-height:Height`,
        value: formatInventoryQuantity(article.heightCm, 'cm'),
      });
    }

    return facts;
  });

  /** Shop specifications followed by the article facts, rendered like the order summary. */
  readonly specificationRows = computed<ShopArticleFact[]>(() => [
    ...this.article().specifications.map((spec) => ({ label: spec.label, value: spec.value })),
    ...this.facts(),
  ]);

  private imageSubscription: Subscription | null = null;
  private loadedArticleKey: string | null = null;

  constructor() {
    effect(() => {
      const article = this.article();
      const key = `${article.id}:${article.images.map((image) => image.id).join(',')}`;

      if (key === this.loadedArticleKey) {
        return;
      }

      this.loadedArticleKey = key;
      untracked(() => this.loadImages(article));
    });

    inject(DestroyRef).onDestroy(() => this.imageSubscription?.unsubscribe());
  }

  imageAlt(image: ShopArticleImage | null): string {
    return image?.altText?.trim() || this.article().title;
  }

  /** Highlights store bare Bootstrap icon keys (`check-circle`). */
  highlightIcon(icon: string): string {
    const name = (icon ?? '').trim();

    return `bi bi-${name || 'check2'}`;
  }

  modeLabel(mode: ServicePlanArticleMode): string {
    return getPlanArticleModeLabel(mode);
  }

  modeDescription(mode: ServicePlanArticleMode): string {
    return getPlanArticleModeDescription(mode);
  }

  private loadImages(article: ShopArticle): void {
    this.imageSubscription?.unsubscribe();
    this.imageUrls.set({});
    this.activeImageIndex.set(0);

    if (article.images.length === 0) {
      this.imageLoading.set(false);

      return;
    }

    this.imageLoading.set(true);

    const subscription = new Subscription();
    let pending = article.images.length;
    const settle = (): void => {
      pending -= 1;

      if (pending <= 0) {
        this.imageLoading.set(false);
      }
    };

    for (const image of article.images) {
      subscription.add(
        loadShopArticleImageDataUrl(this.shopService, article.id, image.id).subscribe({
          next: (url) => {
            this.imageUrls.update((urls) => ({ ...urls, [image.id]: url }));
            settle();
          },
          error: () => settle(),
        }),
      );
    }

    this.imageSubscription = subscription;
  }
}
