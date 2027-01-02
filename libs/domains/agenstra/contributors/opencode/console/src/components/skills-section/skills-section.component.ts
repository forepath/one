import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { DraftStore } from '../configuration-editor/draft.store';
import { EditorContextStore } from '../configuration-editor/editor-context.store';
import { ListsStore } from '../configuration-editor/lists.store';
import { ConfigurationPathListComponent } from '../configuration-path-list/configuration-path-list.component';
import { LockHeadingComponent } from '../lock-heading/lock-heading.component';

/** Skills and instructions. */
@Component({
  selector: 'opencode-skills-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [ConfigurationPathListComponent, LockHeadingComponent],
  templateUrl: './skills-section.component.html',
})
export class SkillsSectionComponent {
  protected readonly context = inject(EditorContextStore);
  protected readonly draft = inject(DraftStore);
  protected readonly lists = inject(ListsStore);
  protected readonly skillEntries = computed(() => this.lists.pathListEntries('skills', '/skills'));
  protected readonly instructionEntries = computed(() => this.lists.pathListEntries('instructions', '/instructions'));
}
