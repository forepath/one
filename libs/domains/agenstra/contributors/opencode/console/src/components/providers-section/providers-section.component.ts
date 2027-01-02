import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
} from '@forepath/shared/frontend/ui-components';

import { CatalogTypeaheadComponent } from '../catalog-typeahead/catalog-typeahead.component';
import { ProviderSearchStore } from '../catalog-typeahead/provider-search.store';
import { DraftStore } from '../configuration-editor/draft.store';
import { EntriesStore } from '../configuration-editor/entries.store';
import { ConfigurationMapListComponent } from '../configuration-map-list/configuration-map-list.component';
import { LockHeadingComponent } from '../lock-heading/lock-heading.component';
import { ProviderEntryComponent } from '../provider-entry/provider-entry.component';

import { ProvidersStore } from './providers.store';

/** Overrides of providers. */
@Component({
  selector: 'opencode-providers-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [
    CatalogTypeaheadComponent,
    ConfigurationMapListComponent,
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    LockHeadingComponent,
    ProviderEntryComponent,
  ],
  templateUrl: './providers-section.component.html',
})
export class ProvidersSectionComponent {
  protected readonly draft = inject(DraftStore);
  protected readonly entries = inject(EntriesStore);
  protected readonly providers = inject(ProvidersStore);
  protected readonly providerSearch = inject(ProviderSearchStore);

  protected toggleCustomProvider(): void {
    if (!this.providers.isCustomProviderMode()) this.providerSearch.clear('override');

    this.providers.toggleCustomProviderMode();
  }
}
