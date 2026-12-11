import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { IDENTITY_AUTH_ENVIRONMENT, type IdentityAuthEnvironment } from '@forepath/identity/frontend';

/**
 * The legal links directly below the public auth pages' card (login, registration, password reset,
 * the public withdrawal form and the like): the legal disclosure, the terms of service and the privacy
 * policy, each only when its URL is configured (`legalDisclosureUrl`, `termsUrl`, `privacyPolicyUrl` on
 * the auth environment; in the apps `cookieConsent.urls`). They open the product's legal pages in a new
 * tab, so a half-filled form stays put. Place it right after the card, in the form column.
 */
@Component({
  selector: 'identity-auth-legal-links',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './auth-legal-links.component.html',
  styleUrl: './auth-legal-links.component.scss',
})
export class IdentityAuthLegalLinksComponent {
  private readonly environment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT);

  protected readonly disclosureUrl = this.environment.legalDisclosureUrl;
  protected readonly termsUrl = this.environment.termsUrl;
  protected readonly privacyPolicyUrl = this.environment.privacyPolicyUrl;
}
