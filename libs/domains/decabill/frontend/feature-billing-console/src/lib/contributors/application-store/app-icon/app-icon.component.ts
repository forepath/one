import { ChangeDetectionStrategy, Component, DestroyRef, OnChanges, inject, input, signal } from '@angular/core';
import { DomSanitizer, type SafeUrl } from '@angular/platform-browser';

import { ApplicationStoreService } from '../application-store.service';

/** Cached object URLs of fetched icons (per repository and app). */
const ICON_CACHE = new Map<string, Promise<string | null>>();

/**
 * Icon of a store app: the SVG is fetched with the session's credentials and shown as an image (an `<img>` never runs
 * scripts of an SVG); apps without an icon get a generic glyph.
 */
@Component({
  selector: 'framework-app-store-icon',
  standalone: true,
  templateUrl: './app-icon.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppStoreIconComponent implements OnChanges {
  private readonly service = inject(ApplicationStoreService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);
  private alive = true;

  readonly repositoryId = input.required<string>();
  readonly app = input.required<string>();
  readonly hasIcon = input(true);
  readonly adminMode = input(false);
  readonly size = input(32);
  readonly url = signal<SafeUrl | null>(null);

  constructor() {
    this.destroyRef.onDestroy(() => (this.alive = false));
  }

  ngOnChanges(): void {
    this.url.set(null);

    if (!this.hasIcon()) return;

    const key = `${this.repositoryId()}/${this.app()}`;
    let pending = ICON_CACHE.get(key);

    if (!pending) {
      pending = new Promise<string | null>((resolve) => {
        this.service.icon(this.repositoryId(), this.app(), this.adminMode()).subscribe({
          next: (blob) => resolve(URL.createObjectURL(new Blob([blob], { type: 'image/svg+xml' }))),
          error: () => resolve(null),
        });
      });
      ICON_CACHE.set(key, pending);
    }

    void pending.then((objectUrl) => {
      // Object URLs of blobs are same-origin `blob:` URLs: safe to bind as image sources.
      if (this.alive && objectUrl) this.url.set(this.sanitizer.bypassSecurityTrustUrl(objectUrl));
    });
  }
}
