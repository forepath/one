import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminInventoryService,
  normalizeInventoryError,
  ServicePlansService,
  type InventoryArticleImage,
  type ServicePlanImage,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

import { DB_DL_DELETE } from '../shared/data-list';

import { SHOP_IMAGE_ACCEPT, SHOP_IMAGE_MAX_BYTES, SHOP_IMAGE_TYPES, SHOP_IMAGES_MAX } from './inventory-shop.util';

/** Blob to `data:` URL (the console CSP allows `data:` images, not `blob:`). */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** A picture as the editor needs it (article and plan pictures share the shape). */
type ShopImage = InventoryArticleImage | ServicePlanImage;

/** Whose pictures the editor manages: a shop article (inventory) or a service plan (order catalog). */
export type ShopImagesOwnerKind = 'article' | 'plan';

/**
 * Shop pictures of an article (detail page) or a service plan (edit modal): upload, previews, alt text, order (the
 * first picture is the cover) and delete. Calls the admin services directly and keeps the list in local signals: the
 * pictures are only used here, so they have no NgRx slice.
 */
@Component({
  selector: 'framework-inventory-article-images',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="d-flex flex-column gap-3" data-testid="inventory-article-images">
      <div class="d-flex flex-wrap align-items-center gap-2">
        <input
          #fileInput
          type="file"
          class="d-none"
          [accept]="accept"
          (change)="onFileSelected($event)"
          [attr.aria-label]="uploadLabel"
          data-testid="inventory-article-image-file"
        />
        <fpc-button
          variant="secondary"
          size="sm"
          [disabled]="busy() || images().length >= maxImages"
          [loading]="uploading()"
          (clicked)="pickFile()"
          data-testid="inventory-article-image-upload"
        >
          <i class="bi bi-upload me-1" aria-hidden="true"></i>{{ uploadLabel }}
        </fpc-button>
        <span class="small text-body-secondary" i18n="@@featureShopAdmin-picturesHint"
          >PNG, JPEG or WebP, up to 5 MB each.</span
        >
      </div>
      @if (error(); as message) {
        <fpc-alert variant="danger" [message]="message" dismissible (closed)="error.set(null)" />
      }
      @if (loading() && images().length === 0) {
        <fpc-empty-state size="sm" loading />
      } @else if (images().length === 0) {
        <p class="text-body-secondary small mb-0" i18n="@@featureShopAdmin-picturesEmpty">No pictures yet.</p>
      } @else {
        <div class="inventory-article-images__grid">
          @for (image of images(); track image.id; let index = $index; let first = $first; let last = $last) {
            <div class="card" data-testid="inventory-article-image">
              <div class="inventory-article-images__thumb">
                @if (previews()[image.id]; as url) {
                  <img [src]="url" [alt]="image.altText || image.fileName" />
                } @else {
                  <i class="bi bi-image text-body-secondary fs-3" aria-hidden="true"></i>
                }
              </div>
              <div class="card-body p-2 d-flex flex-column gap-2">
                <div class="d-flex flex-nowrap align-items-center gap-1 min-w-0">
                  @if (first) {
                    <fpc-badge tone="primary" size="sm" i18n="@@featureShopAdmin-pictureCover">Cover</fpc-badge>
                  }
                  <span class="small text-truncate" [title]="image.altText || image.fileName">{{
                    image.altText || image.fileName
                  }}</span>
                </div>
                <div class="d-flex gap-1 justify-content-end">
                  <fpc-button
                    variant="dark"
                    size="sm"
                    iconOnly
                    [disabled]="busy() || first"
                    (clicked)="move(image, index - 1)"
                    [title]="moveLeftLabel"
                    [ariaLabel]="moveLeftLabel"
                  >
                    <i class="bi bi-arrow-left" aria-hidden="true"></i>
                  </fpc-button>
                  <fpc-button
                    variant="dark"
                    size="sm"
                    iconOnly
                    [disabled]="busy() || last"
                    (clicked)="move(image, index + 1)"
                    [title]="moveRightLabel"
                    [ariaLabel]="moveRightLabel"
                  >
                    <i class="bi bi-arrow-right" aria-hidden="true"></i>
                  </fpc-button>
                  <fpc-button
                    variant="dark"
                    size="sm"
                    iconOnly
                    [disabled]="busy()"
                    (clicked)="openAltText(image)"
                    [title]="editAltLabel"
                    [ariaLabel]="editAltLabel"
                  >
                    <i class="bi bi-pencil" aria-hidden="true"></i>
                  </fpc-button>
                  <fpc-button
                    variant="danger"
                    size="sm"
                    iconOnly
                    [disabled]="busy()"
                    (clicked)="askDelete(image)"
                    [title]="deleteLabel"
                    [ariaLabel]="deleteLabel"
                  >
                    <i class="bi bi-trash" aria-hidden="true"></i>
                  </fpc-button>
                </div>
              </div>
            </div>
          }
        </div>
      }
    </div>

    <fpc-modal [(open)]="altOpen" [title]="editAltLabel" data-testid="inventory-article-image-alt-modal">
      <fpc-form-field
        forId="inventoryArticleImageAlt"
        i18n-label="@@featureShopAdmin-pictureAltText"
        label="Alternative text"
        i18n-hint="@@featureShopAdmin-pictureAltTextHint"
        hint="Describes the picture for screen readers."
      >
        <fpc-form-control
          controlId="inventoryArticleImageAlt"
          name="inventoryArticleImageAlt"
          [(ngModel)]="altText"
          [maxLength]="255"
        />
      </fpc-form-field>
      <div *fpcModalFooter class="d-flex justify-content-end gap-2">
        <fpc-button
          variant="primary"
          [disabled]="busy()"
          [loading]="busy()"
          (clicked)="saveAltText()"
          i18n="@@featureInventory-save"
          >Save</fpc-button
        >
      </div>
    </fpc-modal>

    <fpc-confirm-dialog
      [(open)]="confirmOpen"
      i18n-title="@@featureShopAdmin-pictureDeleteTitle"
      title="Delete picture?"
      [message]="confirmMessage()"
      [confirmLabel]="deleteLabel"
      danger
      [busy]="busy()"
      (confirmed)="runDelete()"
    />
  `,
  styles: [
    `
      .inventory-article-images__grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
        gap: 0.75rem;
      }

      .inventory-article-images__thumb {
        aspect-ratio: 4 / 3;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        background: var(--bs-tertiary-bg);
        border-top-left-radius: inherit;
        border-top-right-radius: inherit;
      }

      .inventory-article-images__thumb img {
        width: 100%;
        height: 100%;
        object-fit: contain;
      }
    `,
  ],
})
export class InventoryArticleImagesComponent {
  /** Id of the article or plan (see `kind`). */
  readonly articleId = input.required<string>();
  readonly kind = input<ShopImagesOwnerKind>('article');
  /** Emitted after the list changed (the owner's picture count). */
  readonly changed = output<number>();

  private readonly inventoryService = inject(AdminInventoryService);
  private readonly plansService = inject(ServicePlansService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  readonly accept = SHOP_IMAGE_ACCEPT;
  readonly maxImages = SHOP_IMAGES_MAX;
  readonly uploadLabel = $localize`:@@featureShopAdmin-pictureUpload:Upload picture`;
  readonly moveLeftLabel = $localize`:@@featureShopAdmin-pictureMoveLeft:Move left`;
  readonly moveRightLabel = $localize`:@@featureShopAdmin-pictureMoveRight:Move right`;
  readonly editAltLabel = $localize`:@@featureShopAdmin-pictureEditAlt:Edit alternative text`;
  readonly deleteLabel = DB_DL_DELETE;
  private readonly typeError = $localize`:@@featureShopAdmin-pictureTypeInvalid:Only PNG, JPEG or WebP pictures can be uploaded.`;
  private readonly sizeError = $localize`:@@featureShopAdmin-pictureTooLarge:The picture is larger than 5 MB.`;

  readonly images = signal<ShopImage[]>([]);
  /** Previews by image id (`data:` URLs). */
  readonly previews = signal<Record<string, string>>({});
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly uploading = signal(false);
  readonly error = signal<string | null>(null);
  readonly altOpen = signal(false);
  readonly altTarget = signal<ShopImage | null>(null);
  altText = '';
  readonly confirmOpen = signal(false);
  readonly deleteTarget = signal<ShopImage | null>(null);

  constructor() {
    effect(() => {
      const articleId = this.articleId();

      untracked(() => {
        this.images.set([]);
        this.previews.set({});

        if (articleId) this.load(articleId);
      });
    });
  }

  confirmMessage(): string {
    const target = this.deleteTarget();
    const name = target?.altText || target?.fileName || '';

    return this.kind() === 'plan'
      ? $localize`:@@featureShopAdmin-planPictureDeleteMessage:The picture ${name}:name: will be removed from the plan.`
      : $localize`:@@featureShopAdmin-pictureDeleteMessage:The picture ${name}:name: will be removed from the shop.`;
  }

  pickFile(): void {
    this.fileInput()?.nativeElement.click();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    input.value = '';

    if (!file) return;

    if (!SHOP_IMAGE_TYPES.includes(file.type)) {
      this.error.set(this.typeError);

      return;
    }

    if (file.size > SHOP_IMAGE_MAX_BYTES) {
      this.error.set(this.sizeError);

      return;
    }

    this.error.set(null);
    this.uploading.set(true);
    this.run(this.api().upload(this.articleId(), file), () => {
      this.uploading.set(false);
      this.load(this.articleId());
    });
  }

  /** Moves a picture to another position (0 = cover). */
  move(image: ShopImage, position: number): void {
    if (position < 0 || position >= this.images().length) return;

    this.run(this.api().update(this.articleId(), image.id, { position }), (images) => this.setImages(images));
  }

  openAltText(image: ShopImage): void {
    this.error.set(null);
    this.altTarget.set(image);
    this.altText = image.altText ?? '';
    this.altOpen.set(true);
  }

  saveAltText(): void {
    const target = this.altTarget();

    if (!target) return;

    this.run(this.api().update(this.articleId(), target.id, { altText: this.altText.trim() || null }), (images) => {
      this.altOpen.set(false);
      this.setImages(images);
    });
  }

  askDelete(image: ShopImage): void {
    this.error.set(null);
    this.deleteTarget.set(image);
    this.confirmOpen.set(true);
  }

  runDelete(): void {
    const target = this.deleteTarget();

    if (!target) return;

    this.run(this.api().delete(this.articleId(), target.id), () => {
      this.confirmOpen.set(false);
      this.deleteTarget.set(null);
      this.previews.update((previews) => {
        const next = { ...previews };

        delete next[target.id];

        return next;
      });
      this.load(this.articleId());
    });
  }

  private load(articleId: string): void {
    this.loading.set(true);
    this.api()
      .list(articleId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (images) => {
          this.loading.set(false);
          this.setImages(images);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(normalizeInventoryError(error));
        },
      });
  }

  private setImages(images: ShopImage[]): void {
    const sorted = [...images].sort((a, b) => a.position - b.position);

    this.images.set(sorted);
    this.changed.emit(sorted.length);

    for (const image of sorted) {
      if (!this.previews()[image.id]) this.loadPreview(image);
    }
  }

  private loadPreview(image: ShopImage): void {
    this.api()
      .content(this.articleId(), image.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          void blobToDataUrl(blob)
            .then((url) => this.previews.update((previews) => ({ ...previews, [image.id]: url })))
            .catch(() => undefined);
        },
        // The tile keeps its placeholder icon.
        error: () => undefined,
      });
  }

  /** Calls of the owner kind (same endpoints shape for articles and plans). */
  private api(): {
    list: (ownerId: string) => Observable<ShopImage[]>;
    upload: (ownerId: string, file: File) => Observable<ShopImage>;
    update: (
      ownerId: string,
      imageId: string,
      patch: { altText?: string | null; position?: number },
    ) => Observable<ShopImage[]>;
    delete: (ownerId: string, imageId: string) => Observable<void>;
    content: (ownerId: string, imageId: string) => Observable<Blob>;
  } {
    if (this.kind() === 'plan') {
      const plans = this.plansService;

      return {
        list: (id) => plans.listPlanImages(id),
        upload: (id, file) => plans.uploadPlanImage(id, file),
        update: (id, imageId, patch) => plans.updatePlanImage(id, imageId, patch),
        delete: (id, imageId) => plans.deletePlanImage(id, imageId),
        content: (id, imageId) => plans.planImageContent(id, imageId),
      };
    }

    const inventory = this.inventoryService;

    return {
      list: (id) => inventory.listArticleImages(id),
      upload: (id, file) => inventory.uploadArticleImage(id, file),
      update: (id, imageId, patch) => inventory.updateArticleImage(id, imageId, patch),
      delete: (id, imageId) => inventory.deleteArticleImage(id, imageId),
      content: (id, imageId) => inventory.articleImageContent(id, imageId),
    };
  }

  private run<T>(request: Observable<T>, onSuccess: (result: T) => void): void {
    this.busy.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.busy.set(false);
        onSuccess(result);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.uploading.set(false);
        this.error.set(normalizeInventoryError(error));
      },
    });
  }
}
