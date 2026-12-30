import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { IDENTITY_AUTH_ENVIRONMENT, type IdentityAuthEnvironment } from '@forepath/identity/frontend';
import { CookieSettingsLinkComponent, CookieSettingsService } from '@forepath/shared/frontend/util-cookie-consent';

/**
 * The legal links directly below the public auth pages' card (login, registration, password reset,
 * the public withdrawal form and the like) and in the signed-in consoles' `identity-legal-bar`: the
 * legal disclosure, the terms of service, the privacy policy and the status page, each only when its
 * URL is configured (`legalDisclosureUrl`, `termsUrl`, `privacyPolicyUrl`, `statusUrl` on the auth
 * environment; in the apps `cookieConsent.urls`). They open the product's legal pages in a new tab,
 * so a half-filled form stays put. Apps with a cookie prompt add "Cookie Settings", which reopens it.
 * On auth pages, place it right after the card, in the form column.
 */
@Component({
  selector: 'identity-auth-legal-links',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CookieSettingsLinkComponent],
  host: { '[class.identity-auth-legal-links-host--single-line]': 'singleLine()' },
  templateUrl: './auth-legal-links.component.html',
  styleUrl: './auth-legal-links.component.scss',
})
export class IdentityAuthLegalLinksComponent {
  /** One line without wrapping or outer margin (`identity-legal-bar`). */
  readonly singleLine = input(false);

  private readonly environment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT);

  protected readonly cookieSettings = inject(CookieSettingsService);
  protected readonly disclosureUrl = this.environment.legalDisclosureUrl;
  protected readonly termsUrl = this.environment.termsUrl;
  protected readonly privacyPolicyUrl = this.environment.privacyPolicyUrl;
  protected readonly statusUrl = this.environment.statusUrl;
}
