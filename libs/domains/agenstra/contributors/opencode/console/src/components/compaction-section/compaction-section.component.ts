import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { DraftStore } from '../configuration-editor/draft.store';
import { ValuesStore } from '../configuration-editor/values.store';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** How long chats are shortened. */
@Component({
  selector: 'opencode-compaction-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [FormsModule, FpcFormControlComponent, SettingsRowComponent],
  templateUrl: './compaction-section.component.html',
})
export class CompactionSectionComponent {
  protected readonly draft = inject(DraftStore);
  protected readonly values = inject(ValuesStore);
}
