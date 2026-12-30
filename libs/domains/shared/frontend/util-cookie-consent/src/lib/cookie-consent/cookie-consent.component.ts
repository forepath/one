import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, inject, OnDestroy, OnInit, PLATFORM_ID, ChangeDetectionStrategy } from '@angular/core';
import { NgcCookieConsentService } from 'ngx-cookieconsent';
import { Subscription } from 'rxjs';

import { CookieSettingsService } from '../cookie-settings.service';

@Component({
  selector: 'framework-cookie-consent',
  imports: [CommonModule],
  template: ``,
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
})
export class CookieConsentComponent implements OnInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly cookieConsentService = inject(NgcCookieConsentService);
  private readonly cookieSettings = inject(CookieSettingsService);
  private subscriptions = new Subscription();

  ngOnInit(): void {
    // Ensure cookie consent initializes on client side after hydration
    if (isPlatformBrowser(this.platformId)) {
      // Subscribe to service observables to trigger our callbacks
      this.setupCallbacks();
      // Wait for DOM to be ready and ensure script is loaded
      this.ensureCookieConsentInitialized();
    }
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  private setupCallbacks(): void {
    // Whether the visitor had accepted before this prompt opened. Reopening keeps the saved choice, so accepting and
    // then declining only shows in the answer.
    let acceptedBefore = false;

    this.subscriptions.add(
      this.cookieConsentService.popupOpen$.subscribe(() => {
        acceptedBefore = this.hasAccepted();
      }),
    );

    this.subscriptions.add(
      this.cookieConsentService.statusChange$.subscribe((event) => {
        if (acceptedBefore && event.status === 'deny') {
          this.pushRevoked();
        }

        acceptedBefore = false;
        this.sendConsentEvent(event.status);
      }),
    );

    // Subscribe to noCookieLaw$ to trigger our onNoCookieLaw callback
    const noCookieLawSub = this.cookieConsentService.noCookieLaw$.subscribe((event) => {
      const win = window as any;

      if (!win.dataLayer) {
        return;
      }

      win.dataLayer.push({ event: 'consent_no_cookie_law', countryCode: event.countryCode, country: event.country });
    });

    this.subscriptions.add(noCookieLawSub);
  }

  private ensureCookieConsentInitialized(): void {
    const checkCookieConsent = () => {
      if (!this.cookieSettings.ensureReady()) {
        setTimeout(checkCookieConsent, 50);

        return;
      }

      if (this.cookieConsentService.hasAnswered()) {
        // User has already answered, send the current consent status
        this.sendConsentEvent(this.cookieConsentService.hasConsented() ? 'allow' : 'deny');
      } else {
        this.cookieConsentService.open();
      }
    };

    setTimeout(checkCookieConsent, 200);
  }

  private hasAccepted(): boolean {
    try {
      return this.cookieConsentService.hasAnswered() && this.cookieConsentService.hasConsented();
    } catch {
      // The prompt is just being created: it only opens by itself without an answer.
      return false;
    }
  }

  private pushRevoked(): void {
    (window as any).dataLayer?.push({ event: 'consent_revoked' });
  }

  private sendConsentEvent(status: 'allow' | 'deny' | 'dismiss'): void {
    const win = window as any;

    if (!win.dataLayer) {
      return;
    }

    if (status === 'allow') {
      win.dataLayer.push({ event: 'consent_given' });
    } else if (status === 'deny') {
      win.dataLayer.push({ event: 'consent_denied' });
    } else if (status === 'dismiss') {
      win.dataLayer.push({ event: 'consent_dismissed' });
    }
  }
}
