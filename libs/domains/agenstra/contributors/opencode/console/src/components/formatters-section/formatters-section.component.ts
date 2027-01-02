import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { readPath } from '../../utils/config-path.utils';
import { DraftStore } from '../configuration-editor/draft.store';
import { EntriesStore } from '../configuration-editor/entries.store';
import { ValuesStore } from '../configuration-editor/values.store';
import { ConfigurationMapListComponent } from '../configuration-map-list/configuration-map-list.component';
import { LockHeadingComponent } from '../lock-heading/lock-heading.component';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** Formatters, and limits for images. */
@Component({
  selector: 'opencode-formatters-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [
    ConfigurationMapListComponent,
    FormsModule,
    FpcFormControlComponent,
    LockHeadingComponent,
    SettingsRowComponent,
  ],
  templateUrl: './formatters-section.component.html',
})
export class FormattersSectionComponent {
  protected readonly draft = inject(DraftStore);
  protected readonly values = inject(ValuesStore);
  protected readonly entries = inject(EntriesStore);
  protected readonly formatterEnabled = computed(() => this.draft.getDisplayPath('formatter') !== false);
  protected readonly isFormatterDirty = computed(
    () =>
      !!this.draft.baselineSnapshot() &&
      (readPath(this.draft.baselineConfig(), 'formatter') === false) !== (this.draft.getPath('formatter') === false),
  );
  protected readonly formatterEntries = computed(() => this.entries.mapEntries('formatter', '/formatter'));

  protected setFormatterEnabled(enabled: boolean): void {
    if (this.draft.isLocked('/formatter')) return;

    if (enabled) {
      if (!this.draft.getPath('formatter')) this.draft.patchPath('formatter', {});

      return;
    }

    // Formatters of the levels above stay. Switching all of them off would remove them.
    if (this.draft.inheritedKeys('/formatter').length === 0) this.draft.patchPath('formatter', false);
  }
}
