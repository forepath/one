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
import { ServicePlansService, ShopService } from '@forepath/decabill/frontend/data-access-billing-console';
import { Subscription } from 'rxjs';

import { loadServicePlanOwnImageDataUrl, loadShopArticleImageDataUrl } from '../shop/shop-article-image';

/**
 * Small square picture of a cart line or a chosen plan: an article picture (`articleId`) or a plan picture (`planId`),
 * as a `data:` URL; a neutral icon without one (box for articles, server stack for plans).
 */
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
        <i
          class="bi"
          [class.bi-box-seam]="kind() === 'article'"
          [class.bi-hdd-stack]="kind() === 'plan'"
          aria-hidden="true"
        ></i>
      }
    </div>
  `,
})
export class CartArticleThumbnailComponent {
  private readonly shopService = inject(ShopService);
  private readonly plansService = inject(ServicePlansService);

  /** Owner of an article picture (also for plan pictures taken from an included article). */
  readonly articleId = input<string | null>(null);
  /** Owner of a plan picture (used when `articleId` is not set). */
  readonly planId = input<string | null>(null);
  /** What the line is (decides the placeholder icon). */
  readonly kind = input<'article' | 'plan'>('article');
  readonly imageId = input<string | null>(null);
  readonly alt = input('');

  readonly url = signal<string | null>(null);

  private subscription: Subscription | null = null;
  private loadedKey: string | null = null;

  constructor() {
    effect(() => {
      const articleId = this.articleId();
      const planId = this.planId();
      const imageId = this.imageId();
      const key = `${articleId ?? '-'}:${planId ?? '-'}:${imageId ?? '-'}`;

      if (key === this.loadedKey) {
        return;
      }

      this.loadedKey = key;
      untracked(() => {
        this.release();

        if (!imageId || (!articleId && !planId)) {
          return;
        }

        const url$ = articleId
          ? loadShopArticleImageDataUrl(this.shopService, articleId, imageId)
          : loadServicePlanOwnImageDataUrl(this.plansService, planId as string, imageId);

        this.subscription = url$.subscribe({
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
