import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { ShopService } from '@forepath/decabill/frontend/data-access-billing-console';
import { Subscription } from 'rxjs';

import { loadShopArticleImageDataUrl } from '../shop/shop-article-image';

/** Small square picture of an article cart line (first shop picture as a `data:` URL; a neutral icon without one). */
@Component({
  selector: 'framework-cart-article-thumbnail',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    ':host { display: block; flex: 0 0 auto; width: 3rem; height: 3rem; }',
    'img { width: 100%; height: 100%; object-fit: contain; }',
  ],
  template: `
    <div
      class="w-100 h-100 d-flex align-items-center justify-content-center bg-body border rounded overflow-hidden text-body-secondary"
    >
      @if (url(); as src) {
        <img [src]="src" [alt]="alt()" />
      } @else {
        <i class="bi bi-box-seam" aria-hidden="true"></i>
      }
    </div>
  `,
})
export class CartArticleThumbnailComponent {
  private readonly shopService = inject(ShopService);

  readonly articleId = input.required<string>();
  readonly imageId = input<string | null>(null);
  readonly alt = input('');

  readonly url = signal<string | null>(null);

  private subscription: Subscription | null = null;
  private loadedKey: string | null = null;

  constructor() {
    effect(() => {
      const articleId = this.articleId();
      const imageId = this.imageId();
      const key = `${articleId}:${imageId ?? '-'}`;

      if (key === this.loadedKey) {
        return;
      }

      this.loadedKey = key;
      untracked(() => {
        this.release();

        if (!imageId) {
          return;
        }

        this.subscription = loadShopArticleImageDataUrl(this.shopService, articleId, imageId).subscribe({
          next: (url) => this.url.set(url),
          error: () => this.url.set(null),
        });
      });
    });

    inject(DestroyRef).onDestroy(() => this.release());
  }

  private release(): void {
    this.subscription?.unsubscribe();
    this.subscription = null;
    this.url.set(null);
  }
}
