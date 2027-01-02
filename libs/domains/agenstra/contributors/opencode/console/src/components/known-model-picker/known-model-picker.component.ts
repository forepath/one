import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcInputGroupComponent,
} from '@forepath/shared/frontend/ui-components';

import type { ModelList } from '../../types/editor.types';
import { builtinModelLabel, builtinProviderLabel } from '../../utils/catalog.utils';
import { CatalogTypeaheadComponent } from '../catalog-typeahead/catalog-typeahead.component';
import { ProviderSearchStore } from '../catalog-typeahead/provider-search.store';
import { ModelListsStore } from '../models-section/model-lists.store';

/** Chooses a provider and one of its models, and adds the model to a list. */
@Component({
  selector: 'opencode-known-model-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CatalogTypeaheadComponent,
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcInputGroupComponent,
  ],
  templateUrl: './known-model-picker.component.html',
})
export class KnownModelPickerComponent {
  readonly list = input.required<ModelList>();
  protected readonly models = inject(ModelListsStore);
  protected readonly search = inject(ProviderSearchStore);
  protected readonly choice = computed(() => this.models.choiceFor(this.list()));
  /** Id of the field for the model. The field for the provider has the same with an ending. */
  protected readonly controlId = computed(() =>
    this.list() === 'model_allow' ? 'agentConfigAllowKnownModel' : 'agentConfigDenyKnownModel',
  );
  protected readonly providerLabel = builtinProviderLabel;
  protected readonly modelLabel = builtinModelLabel;
}
