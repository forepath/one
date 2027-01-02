import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormTextDirective,
} from '@forepath/shared/frontend/ui-components';

import { DraftStore } from '../configuration-editor/draft.store';
import { EditorContextStore } from '../configuration-editor/editor-context.store';
import { RawJsonStore } from '../configuration-editor/raw-json.store';

/** The whole configuration as JSON, with the result of all levels next to it. */
@Component({
  selector: 'opencode-raw-configuration',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [FormsModule, FpcAlertComponent, FpcFormControlComponent, FpcFormFieldComponent, FpcFormTextDirective],
  templateUrl: './raw-configuration.component.html',
})
export class RawConfigurationComponent {
  protected readonly context = inject(EditorContextStore);
  protected readonly draft = inject(DraftStore);
  protected readonly rawJson = inject(RawJsonStore);
  protected readonly accumulatedJson = computed(() => JSON.stringify(this.draft.effective(), null, 2));
}
