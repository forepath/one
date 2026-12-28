import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { CLOUD_PROVIDER_LEGAL } from './provider-terms';

/** The cloud providers with links to their own terms or privacy documents (legal pages). */
@Component({
  selector: 'framework-spirde-provider-terms',
  templateUrl: './provider-terms.component.html',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeProviderTermsComponent {
  readonly documents = input.required<'terms' | 'privacy'>();

  protected readonly providers = CLOUD_PROVIDER_LEGAL;
}
