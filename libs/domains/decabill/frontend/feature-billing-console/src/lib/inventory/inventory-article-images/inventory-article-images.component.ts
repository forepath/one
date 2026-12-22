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
  TemplateRef,
  untracked,
  viewChild,
  type WritableSignal,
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
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

import {
  type BillingModalSwapState,
  restoreUnderlyingBillingModal,
  swapToOverlayBillingModal,
} from '../../billing-modal';
import { DB_DL_DELETE } from '../../shared/data-list';
import { SHOP_IMAGE_ACCEPT, SHOP_IMAGE_MAX_BYTES, SHOP_IMAGE_TYPES, SHOP_IMAGES_MAX } from '../inventory-shop.util';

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
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-article-images.component.html',
  styleUrl: './inventory-article-images.component.scss',
})
export class InventoryArticleImagesComponent {
  /** Id of the article or plan (see `kind`). */
  readonly articleId = input.required<string>();
  readonly kind = input<ShopImagesOwnerKind>('article');
  /**
   * The open state of the modal this component sits in (a plan's edit modal), if any: the delete confirmation and the
   * alternative-text dialog then swap with that modal instead of stacking on top of it.
   */
  readonly hostModalOpen = input<WritableSignal<boolean> | null>(null);
  /** Emitted after the list changed (the owner's picture count). */
  readonly changed = output<number>();

  private readonly inventoryService = inject(AdminInventoryService);
  private readonly plansService = inject(ServicePlansService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');
  /**
   * The upload action (muted icon button and its file input), for the owner to render in its card header or section
   * label row via `ngTemplateOutlet`, like the "+" of a list editor.
   */
  readonly uploadAction = viewChild.required<TemplateRef<unknown>>('uploadAction');

  readonly accept = SHOP_IMAGE_ACCEPT;
  readonly maxImages = SHOP_IMAGES_MAX;
  readonly uploadLabel = $localize`:@@featureShopAdmin-pictureUpload:Upload picture`;
  private readonly uploadHint = $localize`:@@featureShopAdmin-picturesHint:PNG, JPEG or WebP, up to 5 MB each.`;
  /** Hover text of the upload action: what it does and which files it takes. */
  readonly uploadTitle = `${this.uploadLabel} (${this.uploadHint})`;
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
  private readonly hostSwap: BillingModalSwapState = { suspended: false };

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
      this.actionError(this.typeError);

      return;
    }

    if (file.size > SHOP_IMAGE_MAX_BYTES) {
      this.actionError(this.sizeError);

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
    this.openOverlay(this.altOpen);
  }

  saveAltText(): void {
    const target = this.altTarget();

    if (!target) return;

    this.run(this.api().update(this.articleId(), target.id, { altText: this.altText.trim() || null }), (images) => {
      this.altOpen.set(false);
      this.restoreHost();
      this.setImages(images);
    });
  }

  askDelete(image: ShopImage): void {
    this.error.set(null);
    this.deleteTarget.set(image);
    this.openOverlay(this.confirmOpen);
  }

  /** A dialog of this component closed (cancel, close button, Escape, or done): bring the host modal back. */
  onOverlayOpenChange(open: boolean): void {
    if (!open) this.restoreHost();
  }

  private openOverlay(overlayOpen: WritableSignal<boolean>): void {
    swapToOverlayBillingModal({
      underlyingOpen: this.hostModalOpen() ?? undefined,
      overlayOpen,
      swapState: this.hostSwap,
    });
  }

  private restoreHost(): void {
    const host = this.hostModalOpen();

    if (host) restoreUnderlyingBillingModal({ underlyingOpen: host, swapState: this.hostSwap });
  }

  runDelete(): void {
    const target = this.deleteTarget();

    if (!target) return;

    this.run(this.api().delete(this.articleId(), target.id), () => {
      this.confirmOpen.set(false);
      this.restoreHost();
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

  /**
   * A failed picture action: inline above the pictures inside a host modal (the user retries there), a toast on a page.
   * Load errors always stay inline.
   */
  private actionError(message: string): void {
    if (this.hostModalOpen()) this.error.set(message);
    else this.notify.error(message);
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
        this.actionError(normalizeInventoryError(error));
      },
    });
  }
}
