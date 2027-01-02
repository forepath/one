import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcAlertComponent, FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { DraftStore } from '../configuration-editor/draft.store';
import { RawJsonStore } from '../configuration-editor/raw-json.store';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** JSON that is put over all other settings. */
@Component({
  selector: 'opencode-overrides-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [FormsModule, FpcAlertComponent, FpcFormControlComponent, SettingsRowComponent],
  templateUrl: './overrides-section.component.html',
})
export class OverridesSectionComponent {
  protected readonly draft = inject(DraftStore);
  protected readonly rawJson = inject(RawJsonStore);
}
