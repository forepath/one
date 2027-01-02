import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
} from '@forepath/shared/frontend/ui-components';

import { CatalogTypeaheadComponent } from '../catalog-typeahead/catalog-typeahead.component';
import { ProviderSearchStore } from '../catalog-typeahead/provider-search.store';
import { DraftStore } from '../configuration-editor/draft.store';
import { ValuesStore } from '../configuration-editor/values.store';
import { KnownModelPickerComponent } from '../known-model-picker/known-model-picker.component';
import { ProvidersStore } from '../providers-section/providers.store';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

import { ModelListsStore } from './model-lists.store';

/** Which providers and models may be used. */
@Component({
  selector: 'opencode-models-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [
    CatalogTypeaheadComponent,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    KnownModelPickerComponent,
    SettingsRowComponent,
  ],
  templateUrl: './models-section.component.html',
})
export class ModelsSectionComponent {
  protected readonly draft = inject(DraftStore);
  protected readonly values = inject(ValuesStore);
  protected readonly providers = inject(ProvidersStore);
  protected readonly models = inject(ModelListsStore);
  protected readonly providerSearch = inject(ProviderSearchStore);
}
