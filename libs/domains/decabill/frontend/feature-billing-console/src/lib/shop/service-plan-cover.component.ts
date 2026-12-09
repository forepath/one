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
  ServicePlansService,
  ShopService,
  type ServicePlanResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { Subscription } from 'rxjs';

import { loadServicePlanImageDataUrl } from './shop-article-image';

/**
 * Cover picture of a service plan (plan order catalog cards): the first plan picture (else one of an included article),
 * fetched as a blob and shown as a `data:` URL (the console CSP allows no `blob:` images); a neutral icon without
 * pictures. Same box as the article covers.
 */
@Component({
  selector: 'framework-service-plan-cover',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    ':host { display: block; }',
    '.service-plan-cover { aspect-ratio: 4 / 3; width: 100%; }',
    '.service-plan-cover img { width: 100%; height: 100%; object-fit: contain; }',
  ],
  template: `
    <div
      class="service-plan-cover d-flex align-items-center justify-content-center bg-body-tertiary text-body-secondary"
    >
      @if (url(); as src) {
        <img [src]="src" [alt]="alt()" />
      } @else {
        <i class="bi bi-hdd-stack fs-3" aria-hidden="true"></i>
      }
    </div>
  `,
})
export class ServicePlanCoverComponent {
  private readonly plansService = inject(ServicePlansService);
  private readonly shopService = inject(ShopService);

  readonly plan = input.required<ServicePlanResponse>();

  readonly url = signal<string | null>(null);
  readonly alt = computed(() => this.plan().images?.[0]?.altText?.trim() || this.plan().name);

  private subscription: Subscription | null = null;
  private loadedKey: string | null = null;

  constructor() {
    effect(() => {
      const plan = this.plan();
      const image = plan.images?.[0] ?? null;
      const key = image ? `${plan.id}:${image.articleId ?? '-'}:${image.id}` : `${plan.id}:-`;

      if (key === this.loadedKey) {
        return;
      }

      this.loadedKey = key;
      untracked(() => {
        this.release();

        if (!image) {
          return;
        }

        this.subscription = loadServicePlanImageDataUrl(this.plansService, this.shopService, plan.id, image).subscribe({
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
