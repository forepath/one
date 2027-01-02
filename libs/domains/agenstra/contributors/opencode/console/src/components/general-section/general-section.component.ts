import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { SHARE_OPTIONS, UPDATE_OPTIONS } from '../../constants/editor.constants';
import {
  agentConfigDefaultOptionLabel,
  agentConfigShareLabel,
  agentConfigUpdateLabel,
} from '../../labels/configuration-options.labels';
import { DraftStore } from '../configuration-editor/draft.store';
import { ValuesStore } from '../configuration-editor/values.store';
import { DefaultModelComponent } from '../default-model/default-model.component';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** Identity, behavior and workspace. */
@Component({
  selector: 'opencode-general-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [DefaultModelComponent, FormsModule, FpcFormControlComponent, SettingsRowComponent],
  templateUrl: './general-section.component.html',
})
export class GeneralSectionComponent {
  protected readonly draft = inject(DraftStore);
  protected readonly values = inject(ValuesStore);
  protected readonly shareOptions = SHARE_OPTIONS;
  protected readonly updateOptions = UPDATE_OPTIONS;
  protected readonly defaultOptionLabel = agentConfigDefaultOptionLabel();
  protected readonly shareLabel = agentConfigShareLabel;
  protected readonly updateLabel = agentConfigUpdateLabel;
}
