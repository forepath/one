import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { NgcCookieConsentConfig, NgcCookieConsentService } from 'ngx-cookieconsent';

/**
 * Reopens the cookie prompt (the "Cookie Settings" links). The saved choice stays valid until the visitor answers
 * again. Apps without a cookie prompt don't provide the consent service: `available` is false there.
 */
@Injectable({ providedIn: 'root' })
export class CookieSettingsService {
  private readonly document = inject(DOCUMENT);
  private readonly consent = inject(NgcCookieConsentService, { optional: true });
  private readonly config = inject(NgcCookieConsentConfig, { optional: true });
  /** The element that opened the prompt; gets the focus back once the visitor answered. */
  private opener: HTMLElement | null = null;

  readonly available = this.consent !== null;

  constructor() {
    const subscription = this.consent?.popupClose$.subscribe(() => {
      const opener = this.opener;

      this.opener = null;
      opener?.focus({ preventScroll: true });
    });

    inject(DestroyRef).onDestroy(() => subscription?.unsubscribe());
  }

  /**
   * Whether the prompt exists. Creates it when the `cookieconsent` script arrived only after the app started: the
   * consent service then skipped its own initialisation.
   */
  ensureReady(): boolean {
    if (!this.consent || !this.config) {
      return false;
    }

    try {
      this.consent.hasAnswered();

      return true;
    } catch {
      if (!(this.document.defaultView as { cookieconsent?: unknown } | null)?.cookieconsent) {
        return false;
      }

      this.consent.init(this.config);

      return true;
    }
  }

  open(opener?: HTMLElement): void {
    if (!this.consent || !this.ensureReady()) {
      return;
    }

    this.opener = opener ?? null;
    this.consent.open();
    this.document.querySelector<HTMLElement>('.cc-window')?.focus({ preventScroll: true });
  }
}
