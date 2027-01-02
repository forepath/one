import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { builtinModelLabel, builtinProviderLabel } from '../../utils/catalog.utils';
import { AllowDenyStore } from '../configuration-editor/allow-deny.store';
import { DraftStore } from '../configuration-editor/draft.store';

import { DefaultModelStore } from './default-model.store';

/** Choice of the default model: provider and model, or free text as long as there is no catalog. */
@Component({
  selector: 'opencode-default-model',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, FpcFormControlComponent],
  templateUrl: './default-model.component.html',
})
export class DefaultModelComponent {
  protected readonly draft = inject(DraftStore);
  protected readonly allowDeny = inject(AllowDenyStore);
  protected readonly defaultModel = inject(DefaultModelStore);
  protected readonly providerLabel = builtinProviderLabel;
  protected readonly modelLabel = builtinModelLabel;
}
