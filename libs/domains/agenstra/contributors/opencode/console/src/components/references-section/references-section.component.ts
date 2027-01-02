import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcButtonComponent, FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { classifyPathListValue, isLocalEditorPath } from '../../utils/path-list-value.utils';
import { DraftStore } from '../configuration-editor/draft.store';
import { EditorContextStore } from '../configuration-editor/editor-context.store';
import { EntriesStore } from '../configuration-editor/entries.store';
import { ConfigurationMapListComponent } from '../configuration-map-list/configuration-map-list.component';
import { LockHeadingComponent } from '../lock-heading/lock-heading.component';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** Folders and repositories that the assistant may look at. */
@Component({
  selector: 'opencode-references-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [
    ConfigurationMapListComponent,
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    LockHeadingComponent,
    SettingsRowComponent,
  ],
  templateUrl: './references-section.component.html',
})
export class ReferencesSectionComponent {
  protected readonly context = inject(EditorContextStore);
  protected readonly draft = inject(DraftStore);
  protected readonly entries = inject(EntriesStore);
  protected readonly referenceEntries = computed(() => this.entries.mapEntries('references', '/references'));
  protected readonly isLocalEditorPath = isLocalEditorPath;
  protected readonly classifyPathListValue = classifyPathListValue;
}
