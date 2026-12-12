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
import { ShopService, type ShopArticle } from '@forepath/decabill/frontend/data-access-billing-console';
import { Subscription } from 'rxjs';

import { loadShopArticleImageDataUrl } from '../shop-article-image';

/**
 * Cover picture of a shop article (catalog cards, cart lines): the first picture, fetched as a blob and shown as a
 * `data:` URL (the console CSP allows no `blob:` images); a neutral icon without pictures.
 */
@Component({
  selector: 'framework-shop-article-cover',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './shop-article-cover.component.scss',
  templateUrl: './shop-article-cover.component.html',
})
export class ShopArticleCoverComponent {
  private readonly shopService = inject(ShopService);

  readonly article = input.required<ShopArticle>();

  readonly url = signal<string | null>(null);
  readonly alt = computed(() => this.article().images[0]?.altText?.trim() || this.article().title);

  private subscription: Subscription | null = null;
  private loadedKey: string | null = null;

  constructor() {
    effect(() => {
      const article = this.article();
      const image = article.images[0] ?? null;
      const key = image ? `${article.id}:${image.id}` : `${article.id}:-`;

      if (key === this.loadedKey) {
        return;
      }

      this.loadedKey = key;
      untracked(() => {
        this.release();

        if (!image) {
          return;
        }

        this.subscription = loadShopArticleImageDataUrl(this.shopService, article.id, image.id).subscribe({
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
