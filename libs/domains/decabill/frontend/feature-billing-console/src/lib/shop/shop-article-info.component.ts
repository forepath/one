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
import { FpcBadgeComponent, FpcSpinnerComponent } from '@forepath/shared/frontend/ui-components';
import { Subscription } from 'rxjs';

import { formatBillingMoney } from '../billing-format';
import { formatInventoryQuantity, inventoryUnitLabel } from '../inventory/inventory-labels';

import { loadShopArticleImageDataUrl } from './shop-article-image';
import {
  getPlanArticleModeDescription,
  getPlanArticleModeLabel,
  getShopStockStatusBadgeTone,
  getShopStockStatusLabel,
} from './shop-labels';
import { shopAvailableLabel } from './shop-quantity.util';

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
  styles: [
    '.shop-article-info__main-image { aspect-ratio: 4 / 3; object-fit: contain; width: 100%; }',
    '.shop-article-info__placeholder { aspect-ratio: 4 / 3; }',
    '.shop-article-info__thumb { width: 3.5rem; height: 3.5rem; padding: 0.125rem; }',
    '.shop-article-info__thumb img { width: 100%; height: 100%; object-fit: cover; }',
    '.shop-article-info__thumb--active { outline: 2px solid var(--bs-primary); outline-offset: 1px; }',
    '.shop-article-info__badges { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; }',
    '.shop-article-info__description p { white-space: pre-line; }',
    '.shop-article-info__description p:last-child { margin-bottom: 0; }',
  ],
  template: `
    @let item = article();
    <div class="shop-article-info d-flex flex-column gap-3" data-testid="shop-article-info">
      <div class="row g-3">
        @if (item.images.length > 0) {
          <div class="col-md-5">
            <div class="d-flex flex-column gap-2">
              <div class="border rounded overflow-hidden bg-body">
                @if (activeImageUrl(); as url) {
                  <img class="shop-article-info__main-image d-block" [src]="url" [alt]="imageAlt(activeImage())" />
                } @else {
                  <div
                    class="shop-article-info__placeholder d-flex align-items-center justify-content-center text-body-secondary"
                  >
                    @if (imageLoading()) {
                      <fpc-spinner size="sm" />
                    } @else {
                      <i class="bi bi-image fs-2" aria-hidden="true"></i>
                    }
                  </div>
                }
              </div>
              @if (item.images.length > 1) {
                <div class="d-flex flex-wrap gap-2" role="list">
                  @for (image of item.images; track image.id; let index = $index) {
                    <button
                      type="button"
                      role="listitem"
                      class="shop-article-info__thumb btn btn-light border rounded overflow-hidden"
                      [class.shop-article-info__thumb--active]="index === activeImageIndex()"
                      [attr.aria-label]="imageAlt(image)"
                      [attr.aria-pressed]="index === activeImageIndex()"
                      (click)="activeImageIndex.set(index)"
                    >
                      @if (imageUrls()[image.id]; as thumbUrl) {
                        <img [src]="thumbUrl" alt="" />
                      } @else {
                        <i class="bi bi-image text-body-secondary" aria-hidden="true"></i>
                      }
                    </button>
                  }
                </div>
              }
            </div>
          </div>
        }
        <div [class]="item.images.length > 0 ? 'col-md-7' : 'col-12'">
          <div class="d-flex flex-column gap-2 h-100 border rounded p-3 bg-body">
            <h6 class="mb-0">{{ item.title }}</h6>
            <div class="small text-body-secondary">
              <span i18n="@@featureShop-articleNumber">Article number</span>
              <span class="ms-1 font-monospace">{{ item.articleNumber }}</span>
            </div>
            @if (mode() || (quantity() !== null && quantity() !== undefined)) {
              <div class="shop-article-info__badges">
                @if (mode(); as articleMode) {
                  <fpc-badge tone="info">{{ modeLabel(articleMode) }}</fpc-badge>
                }
                @if (quantity() !== null && quantity() !== undefined) {
                  <fpc-badge tone="neutral">{{ quantityLabel() }}</fpc-badge>
                }
              </div>
            }
            @if (mode(); as articleMode) {
              <p class="small text-body-secondary mb-0">{{ modeDescription(articleMode) }}</p>
            }
            <!-- Bottom row: price left, stock status right. -->
            <div class="d-flex flex-wrap align-items-end justify-content-between gap-2 mt-auto pt-2">
              @if (priceLabel(); as price) {
                <div class="fs-5 fw-semibold">
                  {{ price }}
                  <span class="small fw-normal text-body-secondary">{{ perUnitLabel() }}</span>
                </div>
              } @else {
                <span></span>
              }
              <div class="d-flex align-items-center gap-2">
                @if (availableLabel(); as available) {
                  <span class="small text-body-secondary" data-testid="shop-article-available">{{ available }}</span>
                }
                <fpc-badge [tone]="stockTone()">{{ stockLabel() }}</fpc-badge>
              </div>
            </div>
          </div>
        </div>
      </div>

      @if (descriptionParagraphs().length > 0) {
        <div>
          <h6 class="mb-3 small fw-semibold" i18n="@@featureShop-description">Description</h6>
          <div class="shop-article-info__description small border rounded p-3 bg-body d-flex flex-column gap-2">
            @for (paragraph of descriptionParagraphs(); track $index) {
              <p class="mb-0">{{ paragraph }}</p>
            }
          </div>
        </div>
      }

      @if (item.highlights.length > 0) {
        <div>
          <h6 class="mb-3 small fw-semibold" i18n="@@featureShop-features">Features</h6>
          <ul class="list-unstyled d-flex flex-column gap-2 mb-0 small">
            @for (highlight of item.highlights; track $index) {
              <li class="d-flex gap-3 align-items-center lh-1">
                <i
                  class="fs-7 p-2 bg-body-tertiary border rounded"
                  [class]="highlightIcon(highlight.icon)"
                  aria-hidden="true"
                ></i>
                <span>{{ highlight.text }}</span>
              </li>
            }
          </ul>
        </div>
      }

      @if (specificationRows().length > 0) {
        <div>
          <h6 class="mb-3 small fw-semibold" i18n="@@featureShop-specifications">Specifications</h6>
          <dl class="small mb-0 d-flex flex-column gap-2">
            @for (row of specificationRows(); track $index) {
              <div class="d-flex justify-content-between gap-3 border-bottom pb-2">
                <dt class="fw-normal text-body-secondary">{{ row.label }}</dt>
                <dd class="mb-0 text-end">{{ row.value }}</dd>
              </div>
            }
          </dl>
        </div>
      }
    </div>
  `,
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
