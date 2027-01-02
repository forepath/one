import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { DraftStore } from '../configuration-editor/draft.store';
import { ValuesStore } from '../configuration-editor/values.store';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** Messages that keep an environment ready. */
@Component({
  selector: 'opencode-warming-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [FormsModule, FpcFormControlComponent, SettingsRowComponent],
  templateUrl: './warming-section.component.html',
})
export class WarmingSectionComponent {
  protected readonly draft = inject(DraftStore);
  protected readonly values = inject(ValuesStore);
}
