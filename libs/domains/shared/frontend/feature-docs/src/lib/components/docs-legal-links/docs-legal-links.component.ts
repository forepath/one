import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ENVIRONMENT, type EnvironmentWithDocs } from '@forepath/shared/frontend/util-configuration';
import { LocalizedSiteUrlPipe } from '@forepath/shared/frontend/util-meta';

/**
 * Links at the end of every docs page: the product's legal disclosure, terms of service and privacy policy (in the
 * language of the docs) and the status page, each only when configured (`cookieConsent.urls`). The docs counterpart
 * of `identity-auth-legal-links`.
 */
@Component({
  selector: 'framework-docs-legal-links',
  imports: [LocalizedSiteUrlPipe],
  templateUrl: './docs-legal-links.component.html',
  styleUrl: './docs-legal-links.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class DocsLegalLinksComponent {
  protected readonly urls = inject<EnvironmentWithDocs>(ENVIRONMENT).cookieConsent.urls;
}
